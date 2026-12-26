// RB · «진행 중» 띠 + 목록 거르기 + 완료 1개 (2026-12-04 Dave: «왼쪽 상단에 … 진행 중인것도 보여주면 좋겠어» → 카드 답 «각각 따로 주황색 띠를 하나 더 줘.
//      그리고 상단에 찾기 외에 필터로 왼쪽의 폴더 리스트만 추려서 보이게도 해줘. 이 기능은 파일과 할일에도 추가해줘. 그리고 할일에 완료된건 마지막 1개만 보여주고, 더보기로 해줘»)
// ① 맥 레일: 일하는 중인 채팅 세션 셋 → 주황 띠 «진행 중 3» · 처음 두 줄 + «외 1 — 모두 보기» · 펴면 셋 · [보기] 는 그 세션으로 · 목록 머리 위에 선다
// ② 맥 레일 거르기: 목록 머리 돋보기 → 칸 · «독서» 를 치면 그 폴더 줄만 · ⏎ 는 그 폴더로 · ⎋ 면 칸이 닫히고 목록이 돌아온다
// ③ 할 일: «완료» 절이 펴져 있고 끝난 일은 마지막 1개 + «끝난 일 N개 더보기» · 돋보기(할 일·파일)가 마우스를 안 올려도 보인다 · 할 일 거르기
// ④ 폰 홈(390): 주황 띠가 서고 · 목록 머리 돋보기는 바닥 알약(폴더 찾기)을 연다
// 고치기 전 판(origin/main a224574)에서는 ①②③④ 모두 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync as __ex } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (__ex('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '3. Area/모임_독서', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n'); writeFileSync(join(root, '3. Area/모임_독서/CLAUDE.md'), '# y\n')
writeFileSync(join(root, '3. Area/제품_Rondo/todo.md'), '# todo\n\n## 할 일\n- [ ] 표지 문구 고르기: 편집자에게 보냄\n- [ ] 강의 슬라이드 다듬기\n\n## 완료\n- [x] 완료 하나\n- [x] 완료 둘\n- [x] 완료 셋\n- [x] 완료 넷\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = Number(process.env.RB_PORT || 7479), SHOTS = process.env.RB_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const club = await api('/bots/start', { rel: '3. Area/모임_독서' })
const a = await api(`/bots/${bot.id}/sessions`, { name: '보는 세션' })
const runs = []
for (const n of ['일 하나', '일 둘']) runs.push(await api(`/bots/${bot.id}/sessions`, { name: n }))
runs.push(await api(`/bots/${club.id}/sessions`, { name: '발제 정리' }))
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await wait(250) } return null }
const out = {}; let ok = true
try {
  for (const r of runs) await api(`/sessions/${r.id}/send`, { text: '느린일 40초' })
  // ── ① 맥 레일 ──
  const pg = await br.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 })
  const band = '.side.left .rband'
  const seen = await until(() => pg.evaluate((q) => { const b = document.querySelector(q); return b && b.querySelectorAll('.cx-it').length === 2 ? true : null }, band))
  const look = seen ? await pg.evaluate((q) => { const b = document.querySelector(q); const lh = document.querySelector('.side.left .lhead'); return { head: b.querySelector('.cx-gl')?.textContent, rows: [...b.querySelectorAll('.cx-it')].map((r) => r.textContent), more: b.querySelector('.cx-more')?.textContent, border: getComputedStyle(b).borderTopColor, dot: getComputedStyle(b.querySelector('.cx-d')).backgroundColor, aboveList: !!(lh && (b.compareDocumentPosition(lh) & Node.DOCUMENT_POSITION_FOLLOWING)), el: b.querySelector('.cx-el')?.textContent } }, band) : null
  out.band = { seen: !!seen, look, ok: !!seen && /진행 중\s*3/.test(look.head) && /외 1 — 모두 보기/.test(look.more ?? '') && /224, 136, 80/.test(look.dot) && look.aboveList && /방금|분째/.test(look.el ?? '') }
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'ef-01_맥-레일-진행중-띠.png'), clip: { x: 0, y: 0, width: 420, height: 560 } })
  if (seen) await pg.click(`${band} .cx-more`)
  const three = await until(() => pg.evaluate((q) => document.querySelectorAll(`${q} .cx-it`).length === 3 || null, band))
  const sid0 = seen ? await pg.getAttribute(`${band} .cx-it >> nth=0`, 'data-sid') : null
  if (sid0) await pg.click(`${band} .cx-it[data-sid="${sid0}"] .cx-see`)
  const went = sid0 ? await until(() => pg.evaluate((sid) => location.hash.includes(`s=${sid}`), sid0)) : null
  out.expand = { three: !!three, went: !!went, ok: !!three && !!went }
  // ── ② 맥 레일 거르기 ──
  await pg.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(300)
  const before = await pg.$$eval('.side.left .sb-list .brow', (l) => l.length)
  await pg.click('.side.left .lfind input')
  const focused = await until(() => pg.evaluate(() => document.activeElement?.getAttribute('aria-label') === '폴더 찾기' || null))
  await pg.keyboard.type('독서'); await wait(250)
  const left = await pg.$$eval('.side.left .sb-list .brow', (l) => l.map((b) => b.dataset.id))
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'ef-02_맥-레일-폴더-거르기.png'), clip: { x: 0, y: 0, width: 420, height: 560 } })
  await pg.keyboard.press('Enter')
  const goClub = await until(() => pg.evaluate((id) => location.hash.includes(`bot=${id}`), club.id))
  await pg.click('.side.left .lfind input'); await pg.keyboard.type('독서'); await pg.keyboard.press('Escape'); await wait(250)
  const after = await pg.$$eval('.side.left .sb-list .brow', (l) => l.length)
  const closed = (await pg.inputValue('.side.left .lfind input')) === ''
  out.filter = { before, focused: !!focused, left, goClub: !!goClub, after, closed, ok: before >= 2 && !!focused && left.length === 1 && left[0] === club.id && !!goClub && after === before && closed }
  // ── ③ 할 일 · 파일 돋보기 ──
  await pg.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 })
  await until(() => pg.$('.tsec'))
  await pg.mouse.move(5, 5); await wait(200)
  const td = await pg.evaluate(() => {
    const secs = [...document.querySelectorAll('.tsec')].map((h) => ({ sec: h.textContent ?? '', rows: [...(h.parentElement?.querySelectorAll('.todo:not(.add):not(.addbtn)') ?? [])].map((r) => ({ done: r.classList.contains('done'), tx: r.textContent ?? '' })), more: [...(h.parentElement?.querySelectorAll('.todo.addbtn.more') ?? [])].map((b) => b.textContent ?? '') }))
    const flts = [...document.querySelectorAll('.sech .ib.flt')].map((b) => { let o = 1; for (let e = b; e && !e.classList.contains('sech'); e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return { label: b.getAttribute('aria-label') ?? b.getAttribute('title'), o } })
    return { secs, flts }
  })
  const doneSec = td.secs.find((x) => /완료/.test(x.sec))
  const peekOk = !!doneSec && doneSec.rows.length === 1 && /완료 넷/.test(doneSec.rows[0].tx) && doneSec.more.some((m) => /끝난 일 3개 더보기/.test(m))
  const fltOk = td.flts.length >= 2 && td.flts.every((f) => f.o > 0.9)
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'ef-03_맥-할일-완료1개-돋보기.png'), clip: { x: 1400 - 460, y: 0, width: 460, height: 900 } })
  await pg.click('.sech .ib.flt[aria-label="할 일 거르기"]')
  await until(() => pg.$('input[aria-label="할 일 거르기"]'))
  await pg.fill('input[aria-label="할 일 거르기"]', '슬라이드'); await wait(250)
  const hits = await pg.$$eval('.todo:not(.add):not(.addbtn)', (l) => l.map((r) => r.textContent ?? ''))
  await pg.fill('input[aria-label="할 일 거르기"]', '완료 둘'); await wait(250)
  const hitsDone = await pg.$$eval('.todo:not(.add):not(.addbtn)', (l) => l.map((r) => r.textContent ?? ''))
  out.todo = { doneSec, flts: td.flts, hits, hitsDone, ok: peekOk && fltOk && hits.length === 1 && /슬라이드/.test(hits[0]) && hitsDone.length === 1 && /완료 둘/.test(hitsDone[0]) }
  await pg.close()
  // ── ④ 폰 홈 ──
  const ph = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await ph.goto(base + '/'); await ph.waitForSelector('.mhome', { timeout: 15000 })
  const pb = await until(() => ph.evaluate(() => { const b = document.querySelector('.mhome .rband'); if (!b) return null; const r = b.querySelector('.cx-it').getBoundingClientRect(); return { head: b.querySelector('.cx-gl')?.textContent, h: r.height, n: b.querySelectorAll('.cx-it').length } }))
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'ef-04_폰-홈-진행중-띠.png') })
  await ph.tap('.mhome .lfind input')
  const pill = await until(() => ph.evaluate(() => document.activeElement?.getAttribute('aria-label') === '폴더 찾기' || null))
  out.phone = { pb, pill: !!pill, ok: !!pb && /진행 중/.test(pb.head) && pb.h >= 44 && pb.n === 2 && !!pill }
  await ph.screenshot({ path: join(data, 'phone.png') })
  // ── ⑤ BG · 뒤에서 도는 셸 명령만 남은 세션 (2026-12-07 Dave «백그라운드에서 도는 작업만 있을때는 진행 중으로 표시가 안되네») ──
  //    턴은 끝났고(state ≠ running) 서브에이전트도 없는데 셸 하나가 뒤에서 돈다 → 세션 정보 bg 1 · 주황 띠에 그 세션이 선다.
  //    고치기 전 판에서는 bg 0 이라 띠에서 빠졌다(서브에이전트 카드만 셌다).
  const sh = await api(`/bots/${club.id}/sessions`, { name: '빌드 뒤에서' })
  await api(`/sessions/${sh.id}/send`, { text: '셸만 뒤에서' })
  const info = await until(async () => { const l = await api(`/bots/${club.id}/sessions`); const x = (Array.isArray(l) ? l : l.sessions ?? []).find((y) => y.id === sh.id); return x && x.state !== 'running' && x.lastReplyAt ? x : null }, 60)
  const pd = await br.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await pd.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pd.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pd.waitForSelector('.composer .cin', { timeout: 15000 })
  const inBand = await until(async () => { if (await pd.$(`${band} .cx-more`) && !(await pd.$(`${band} .cx-it[data-sid="${sh.id}"]`))) await pd.click(`${band} .cx-more`).catch(() => {}); return pd.$(`${band} .cx-it[data-sid="${sh.id}"]`) })
  out.bgShell = { state: info?.state, bg: info?.bg, inBand: !!inBand, ok: !!info && info.bg === 1 && !!inBand }
  if (SHOTS) await pd.screenshot({ path: join(SHOTS, 'ef-05_맥-레일-셸만-뒤에서.png'), clip: { x: 0, y: 0, width: 420, height: 560 } })
  await pd.close()
} catch (e) { out.error = String(e?.stack ?? e); ok = false }
for (const [k, v] of Object.entries(out)) { if (k === 'error') continue; const g = v.ok ? 'OK  ' : 'FAIL'; if (!v.ok) ok = false; console.log(`${g} ${k} ${JSON.stringify(v)}`) }
if (out.error) console.log('ERROR', out.error)
await br.close(); host.kill()
console.log(ok ? 'run-band OK' : 'run-band FAIL')
process.exit(ok ? 0 : 1)
