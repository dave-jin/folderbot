// FT · 집중 타이머 1판 (2026-12-18 Dave 카드 «집중 타이머 시작» · 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html`)
// ① 맥 1440: 할 일 줄에 손을 올리면 [25분] → 누르면 그 폴더 채팅 위에 집중 띠(25:00 언저리 · 멈추기 · 막대) · 레일에도 띠 · [25분] 단추는 사라진다
//    띠는 세션 줄 아래에 서고 대화 첫 줄을 가리지 않는다
// ② 폰 390: 시작 단추가 없다(할 일 줄에도 없음 · 호스트도 tier=phone 시작을 400 으로 막는다) · 홈과 채팅에 같은 띠 · 멈추기 단추는 44px 이상
// ③ 폰에서 멈추기 → 맥과 폰에 «끝남 · 한 번 더 · 여기까지» 창 · 폰에서 «끝남» → todo.md 그 줄이 완료 · 그 폴더 `.folderbot/focus/<맥>.jsonl` 에 한 줄
//    → 맥 띠는 «쉬는 중 · 그만 쉬기» → 누르면 띠가 사라진다
// ④ 다시 붙기: 집중 중에 새로 연 화면도 첫 화면부터 띠가 선다(`/api/state` 의 focus)
// 고치기 전 판(main 94abaae)에는 /api/focus · 띠 · 단추가 없어 ①~④ 모두 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync as __ex, readdirSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (__ex('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const FOLDER = join(root, '3. Area/제품_Rondo')
writeFileSync(join(FOLDER, 'CLAUDE.md'), '# x\n')
writeFileSync(join(FOLDER, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 강의 슬라이드 넘기기: 사례 두 장\n- [ ] 견적서 고치기\n\n## 완료\n- [x] 지난 일\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = Number(process.env.FT_PORT || 7483), SHOTS = process.env.FT_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const raw = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json().catch(() => null) } }
const api = async (p, body) => (await raw(p, body)).j
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const a = await api(`/bots/${bot.id}/sessions`, { name: '보는 세션' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await wait(250) } return null }
const open = async (vp, mobile, hash) => {
  const pg = await br.newPage({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) })
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(base + hash)
  return pg
}
const out = {}; let ok = true
try {
  // ── ① 맥 ──
  const mac = await open({ width: 1440, height: 900 }, false, `/#bot=${bot.id}&s=${a.id}`)
  await mac.waitForSelector('.composer .cin', { timeout: 15000 })
  const row = await until(() => mac.$('.todo:not(.done):has-text("강의 슬라이드 넘기기")'))
  if (row) await row.hover()
  const go = await until(() => mac.$('.todo:not(.done):has-text("강의 슬라이드 넘기기") [data-focus-go]'))
  // 🔴 [25분] 은 다른 도구처럼 아이콘 하나 — 넓으면 겹쳐 뜨는 도구 칸이 줄 가운데를 덮어, 줄을 두 번 눌러 펼치다 집중이 시작된다(12/18 smoke 실측)
  const geo = go && await go.evaluate((b) => { const r = b.getBoundingClientRect(), row = b.closest('.todo').getBoundingClientRect(), tl = b.closest('.tools').getBoundingClientRect(); return { w: Math.round(r.width), toolsLeft: Math.round(tl.left), mid: Math.round(row.left + row.width / 2) } })
  const slim = !!geo && geo.w <= 24 && geo.toolsLeft > geo.mid
  if (go) await go.click()
  const band = await until(() => mac.evaluate(() => { const b = document.querySelector('.col.chat > .fband'); if (!b) return null
    const st = document.querySelector('.sstrip')?.getBoundingClientRect(), r = b.getBoundingClientRect(), body = document.querySelector('.chat-body')
    const first = body?.firstElementChild?.getBoundingClientRect()
    return { clock: b.querySelector('.fb-clock')?.textContent, title: b.querySelector('.fb-n')?.textContent, stop: !!b.querySelector('.btn')?.textContent?.includes('멈추기'), bar: !!b.querySelector('.fb-bar i'),
      belowStrip: !st || r.top >= st.bottom - 1, firstBelow: !first || first.top >= r.bottom - 1 } }))
  const rail = await until(() => mac.evaluate(() => document.querySelector('.side.left .fband.rail')?.textContent ?? null))
  const goneBtn = await until(() => mac.evaluate(() => !document.querySelector('[data-focus-go]') || null))
  out.mac = { go: !!go, geo, slim, band, rail, goneBtn: !!goneBtn, ok: !!go && slim && !!band && /^2[45]:\d\d$/.test(band.clock ?? '') && /강의 슬라이드 넘기기/.test(band.title ?? '') && band.stop && band.bar && band.belowStrip && band.firstBelow && /집중 중/.test(rail ?? '') && !!goneBtn }
  if (SHOTS) await mac.screenshot({ path: join(SHOTS, 'ft-01_맥-집중-띠.png') })
  // ── ② 폰 ──
  let est = (await api(`/bots/${bot.id}/todo`)).find((t) => t.title === '견적서 고치기')
  const refuse = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'phone' })
  const ph = await open({ width: 390, height: 844 }, true, '/')
  await ph.waitForSelector('.mhome', { timeout: 15000 })
  const home = await until(() => ph.evaluate(() => document.querySelector('.mhome .fband.rail')?.textContent ?? null))
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'ft-02_폰-홈-집중-띠.png') })
  await ph.goto(base + `/#bot=${bot.id}&s=${a.id}`)
  const pband = await until(() => ph.evaluate(() => { const b = document.querySelector('.col.chat > .fband'); if (!b) return null; const btn = b.querySelector('.btn'); const hd = document.querySelector('.chat-hdr')?.getBoundingClientRect(); const r = b.getBoundingClientRect(); return { h: btn?.getBoundingClientRect().height ?? 0, t: btn?.textContent, belowHdr: !hd || r.top >= hd.bottom - 1, over: document.documentElement.scrollWidth > innerWidth } }))
  const noStart = await ph.evaluate(() => !document.querySelector('[data-focus-go]'))
  out.phone = { refuse: refuse.status, home, pband, noStart, ok: refuse.status === 400 && /집중 중/.test(home ?? '') && !!pband && pband.h >= 44 && /멈추기/.test(pband.t ?? '') && pband.belowHdr && !pband.over && noStart }
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'ft-03_폰-채팅-집중-띠.png') })
  // ── ③ 멈추기 → 고르기 → 끝남 → 쉬기 → 그만 쉬기 ──
  await ph.tap('.col.chat > .fband .btn')
  const pPick = await until(() => ph.evaluate(() => { const m = document.querySelector('.fpick'); return m ? { title: m.querySelector('.modal-h b')?.textContent, n: m.querySelectorAll('.fp-ch').length, note: m.querySelector('.fp-note')?.textContent, h: Math.min(...[...m.querySelectorAll('.fp-ch')].map((b) => b.getBoundingClientRect().height)),
    // 흰 단추 위 글자가 보이는가 — 글자색과 바탕색이 같으면 «끝남» 이 사라진다(첫 캡처에서 실제로 났다)
    seen: [...m.querySelectorAll('.fp-ch')].every((b) => getComputedStyle(b.querySelector('b')).color !== getComputedStyle(b).backgroundColor),
    // 폰은 아래에서 내용 높이만큼 뜬다(확인 창 .modal.conf 와 같은 방식) — 화면을 꽉 채우면 밑이 텅 빈다(12/18 첫 캡처)
    sheet: (() => { const r = m.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(innerHeight - r.bottom), h: Math.round(r.height), vh: innerHeight } })() } : null }))
  const mPick = await until(() => mac.evaluate(() => !!document.querySelector('.fpick') || null))
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'ft-04_폰-끝낼-때-고르기.png') })
  if (SHOTS) await mac.screenshot({ path: join(SHOTS, 'ft-05_맥-끝낼-때-고르기.png') })
  await ph.tap('.fpick [data-choice="done"]')
  const todoDone = await until(async () => { const l = await api(`/bots/${bot.id}/todo`); const it = (Array.isArray(l) ? l : []).find((t) => t.title === '강의 슬라이드 넘기기'); return it?.done ? it : null })
  const dir = join(FOLDER, '.folderbot', 'focus')
  const rec = await until(() => { try { const f = readdirSync(dir).filter((x) => x.endsWith('.jsonl')); return f.length ? { file: f[0], line: JSON.parse(readFileSync(join(dir, f[0]), 'utf8').trim().split('\n').pop()) } : null } catch { return null } })
  const rest = await until(() => mac.evaluate(() => { const b = document.querySelector('.side.left .fband.rail'); return b && b.dataset.focus === 'rest' && /그만 쉬기/.test(b.textContent ?? '') ? b.textContent : null }))
  const pickGone = await until(() => mac.evaluate(() => !document.querySelector('.fpick') || null))
  if (rest) await mac.click('.side.left .fband.rail .btn')
  const cleared = await until(() => mac.evaluate(() => !document.querySelector('.fband') || null))
  out.pick = { pPick, mPick: !!mPick, todoDone: !!todoDone, rec, rest, pickGone: !!pickGone, cleared: !!cleared,
    ok: !!pPick && pPick.n === 3 && /1분 집중했어요/.test(pPick.title ?? '') && /기록돼요/.test(pPick.note ?? '') && pPick.h >= 44 && pPick.seen && pPick.sheet.h < pPick.sheet.vh * 0.6 && pPick.sheet.bottom <= 60 && !!mPick && !!todoDone && !!rec && rec.line.pick === 'done' && rec.line.min === 1 && rec.line.title === '강의 슬라이드 넘기기' && !!rest && !!pickGone && !!cleared }
  // ── ④ 다시 붙기 ──
  // 앞에서 한 줄을 끝내 «완료» 로 옮겼다 — 줄 번호가 밀렸으니 다시 읽는다(옛 번호로 보내면 호스트가 409 로 막는다 · 그것도 계약)
  const stale = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' })
  est = (await api(`/bots/${bot.id}/todo`)).find((t) => t.title === '견적서 고치기')
  const s2 = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' })
  const busy = await raw('/focus', { act: 'start', botId: bot.id, line: est.line, title: est.title, tier: 'desktop' })
  const fresh = await open({ width: 1440, height: 900 }, false, `/#bot=${bot.id}&s=${a.id}`)
  await fresh.waitForSelector('.composer .cin', { timeout: 15000 })
  const first = await until(() => fresh.evaluate(() => document.querySelector('.col.chat > .fband .fb-n')?.textContent ?? null), 12)
  await raw('/focus', { act: 'stop' }); await raw('/focus', { act: 'pick', choice: 'stop' })
  const off = await until(() => fresh.evaluate(() => !document.querySelector('.fband') || null))
  out.resync = { stale: stale.status, start: s2.status, busy: busy.status, first, off: !!off, ok: stale.status === 409 && s2.status === 200 && busy.status === 409 && /견적서 고치기/.test(first ?? '') && !!off }
  await ph.close(); await mac.close(); await fresh.close()
} catch (e) { out.error = String(e?.stack ?? e); ok = false }
for (const [k, v] of Object.entries(out)) { if (k === 'error') continue; const g = v.ok ? 'OK  ' : 'FAIL'; if (!v.ok) ok = false; console.log(`${g} ${k} ${JSON.stringify(v)}`) }
if (out.error) console.log('ERROR', out.error)
await br.close(); host.kill()
console.log(ok ? 'focus OK' : 'focus FAIL')
process.exit(ok ? 0 : 1)
