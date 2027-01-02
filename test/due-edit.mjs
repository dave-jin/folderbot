// 마감 칩에서 날짜 바꾸기 (DZ · 2026-12-02 Dave «A안 · 목록 칩 바로»)
// ① 데스크톱: 레일 칩을 누르면 그 자리에 창이 뜨고(줄을 눌러 봇으로 가지 않는다) → 12/10 을 골라 바꾸면 폴더 이름의 날짜만 바뀌고
//    봇은 같은 id·세션째 따라간다 → 알림의 «되돌리기» 로 옛 이름에 돌아온다
// ② 같은 이름 폴더가 있으면 400 · 날짜 없는 폴더는 400
// ③ 폰(390): 개요 제목 옆 칩이 손가락 크기 단추이고, 누르면 아래 시트가 화면 안에 뜬다 · 취소로 닫힌다
// 실패면 exit 1. `npm run qa` 끝에서 돈다. 캡처는 FB_SHOTS 폴더가 있으면 남긴다.
import { phoneTab } from './fixtures/phone.mjs'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const SHOTS = process.env.FB_SHOTS || ''
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
const OLD = '2. Projects/2026-11-23_강의-카카오페이-LLM위키', NEW = '2. Projects/2026-12-10_강의-카카오페이-LLM위키'
for (const d of ['1. Inbox', OLD, '2. Projects/2026-12-11_강의-카카오페이-LLM위키', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, OLD, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7473, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const call = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() } }
const api = async (p, body) => (await call(p, body)).j
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: OLD })
const area = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const sess = await api(`/bots/${bot.id}/sessions`, { name: '따라오나' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true
const until = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(150) } return false }
try {
  // ── 데스크톱 ──
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(base + `/#bot=${area.id}`); await pg.waitForSelector(`.brow[data-id="${bot.id}"] .due.dedit`, { timeout: 15000 }).catch(() => null)
  const chip = await pg.evaluate((id) => document.querySelector(`.brow[data-id="${id}"] .due.dedit`)?.textContent ?? null, bot.id)
  const noArea = await pg.evaluate((id) => !document.querySelector(`.brow[data-id="${id}"] .due`), area.id)
  await pg.click(`.brow[data-id="${bot.id}"] .due.dedit`); await wait(500)
  const pop = await pg.evaluate(() => { const p = document.querySelector('.duepop .duebody'); if (!p) return null; const r = p.closest('.duepop').getBoundingClientRect(); return { t: p.querySelector('.dnav span')?.textContent, seg: p.querySelector('.dseg .on')?.textContent, x: Math.round(r.left), w: Math.round(r.width), bottom: Math.round(r.bottom), vh: innerHeight } })
  const stayed = await pg.evaluate(() => location.hash)
  out.open = { chip, noArea, pop, stayed, ok: chip === '11/23 지남' && noArea && !!pop && pop.t === '2026년 11월' && pop.seg === '날짜' && pop.bottom <= pop.vh && stayed.includes(area.id) }
  await pg.click('.duepop .dnav .ib[aria-label="뒤로"]'); await wait(150)
  await pg.click('.duepop .dcal.day button:text-is("10")'); await wait(150)
  const prev = await pg.evaluate(() => ({ ins: document.querySelector('.duepop .dname ins')?.textContent, del: document.querySelector('.duepop .dname del')?.textContent, name: document.querySelector('.duepop .dname')?.textContent, dis: document.querySelector('.duepop .dbtns .btn.primary')?.disabled }))
  out.preview = { ...prev, ok: prev.ins === '2026-12-10' && prev.del === '2026-11-23' && prev.name === '2026-11-232026-12-10_강의-카카오페이-LLM위키' && prev.dis === false }
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'due-1-desktop-pop.png') })
  await pg.click('.duepop .dbtns .btn.primary')
  const toastOk = await until(() => pg.evaluate(() => /마감을 12\/10 로 바꿨어요/.test(document.querySelector('.toast')?.textContent ?? '')))
  const moved = existsSync(join(root, NEW)) && !existsSync(join(root, OLD))
  const nb = (await api('/bots')).find((b) => b.id === bot.id)
  const ss = await api(`/bots/${bot.id}/sessions`)
  const chipAfter = await pg.evaluate((id) => document.querySelector(`.brow[data-id="${id}"] .due`)?.textContent, bot.id)
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'due-2-desktop-done.png') })
  out.change = { toastOk, moved, rel: nb?.rel, sessions: Array.isArray(ss) ? ss.map((s) => s.id) : ss, chipAfter, ok: toastOk && moved && nb?.rel === NEW && Array.isArray(ss) && ss.some((s) => s.id === sess.id) && /^12\/10/.test(chipAfter ?? '') }
  await pg.click('.toast [data-toast-act]')
  const undone = await until(() => existsSync(join(root, OLD)) && !existsSync(join(root, NEW)))
  const relBack = (await api('/bots')).find((b) => b.id === bot.id)?.rel
  out.undo = { undone, relBack, ok: undone && relBack === OLD }
  out.desktopErrs = errs
  await pg.close()

  // ── 막힐 때 ──
  const dup = await call(`/bots/${bot.id}/due`, { due: '2026-12-11' })
  const plain = await call(`/bots/${area.id}/due`, { due: '2026-12-11' })
  const bad = await call(`/bots/${bot.id}/due`, { due: '2026-02-30' })
  out.guard = { dup, plain, bad, ok: dup.status === 400 && /같은 이름의 폴더/.test(dup.j.error) && plain.status === 400 && /날짜로 시작하는 폴더만/.test(plain.j.error) && bad.status === 400 && existsSync(join(root, OLD)) }

  // ── 폰 (390) — 개요 제목 옆 칩 → 아래 시트 ──
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); const perrs = []; ph.on('pageerror', (e) => perrs.push(e.message))
  await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await ph.goto(base + `/#bot=${bot.id}&s=${sess.id}`); await ph.waitForSelector('.composer', { timeout: 10000 }); await wait(500)
  await phoneTab(ph, bot.id, 'info'); await ph.waitForSelector('.panel .ovw .oh .opage', { timeout: 6000 }); await wait(300)
  await ph.tap('.panel .ovw .oh .opage'); await ph.waitForSelector('.ovp .ovp-due', { timeout: 6000 }); await wait(300)
  const pchip = await ph.evaluate(() => { const r = document.querySelector('.ovp .ovp-due').getBoundingClientRect(); return { h: Math.round(r.height), w: Math.round(r.width), t: document.querySelector('.ovp .ovp-due').textContent } })
  await ph.tap('.ovp .ovp-due'); await wait(500)
  const sheet = await ph.evaluate(() => { const s = document.querySelector('.duesheet'); if (!s) return null; const r = s.getBoundingClientRect(); const btn = [...s.querySelectorAll('.dbtns .btn')].map((b) => Math.round(b.getBoundingClientRect().height)); const day = s.querySelector('.dcal.day button')?.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, btn, day: day ? Math.round(day.height) : 0, sw: document.documentElement.scrollWidth } })
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'due-3-phone-sheet.png') })
  await ph.tap('.duesheet .dbtns .btn:not(.primary)'); await wait(300)
  const closed = !(await ph.$('.duesheet'))
  const rowChip = await ph.evaluate(() => !!document.querySelector('.mrow .due.dedit'))
  out.phone = { pchip, sheet, closed, rowChip, perrs, ok: pchip.h >= 28 && /11\/23/.test(pchip.t) && !!sheet && sheet.l >= 0 && sheet.r <= sheet.vw && sheet.b <= sheet.vh + 1 && sheet.btn.every((h) => h >= 44) && sheet.day >= 40 && sheet.sw <= sheet.vw && closed && !rowChip }
  await ctx.close()

  ok = out.open.ok && out.preview.ok && out.change.ok && out.undo.ok && out.guard.ok && out.phone.ok && !errs.length && !perrs.length
  out.ok = ok
  console.log(JSON.stringify(out, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill() }
process.exit(ok ? 0 : 1)
