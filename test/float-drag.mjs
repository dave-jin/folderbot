// 떠 있는 메뉴는 창 끌기 영역에서 빠진다 (FD · 2026-12-10 Dave 맥북: «새채팅 -> 클로드/코덱스 클릭이 안돼» · 항목을 누른 채 끌면 창이 움직였다)
// ① 맥 앱(.app.desktop) 오케스트레이터 «새 주제» 메뉴 — 메뉴 뒤에 창 끌기 영역이 깔려 있어도 항목 자리는 끌기 영역이 아니다
// ② 에이전트가 둘일 때 데스크톱·폰 모두 Claude Code · Codex 를 누르면 그 에이전트의 새 주제가 열린다(one-thread 는 에이전트가 하나라 메뉴가 안 뜬다)
// ⚠ 헤드리스 클릭은 화면 코드에 바로 들어가 macOS 의 창 끌기를 건너뛴다 — 그래서 누르기만으로는 이 고장을 못 잡는다.
//    Electron 이 하는 셈(문서 차례로 drag 는 더하고 no-drag 는 뺀다)을 그대로 해서 항목 한가운데가 끌기 영역인지 본다.
// 실패면 exit 1. `npm run qa` 끝에서 돈다.
import { chmodSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const [root, data, fbHome, claudeCfg] = ['vault', 'data', 'home', 'claude'].map((x) => mkdtempSync(join(tmpdir(), `fb-${x}-`)))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
const codex = join(process.cwd(), 'test/fixtures/stub-codex.mjs'); chmodSync(codex, 0o755)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: codex, FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7476, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => (await (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json())
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(150) } return false }
const topic = await api('/bots/orch/sessions', { name: '주제 1' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true

/** 메뉴 단추마다 — 그 한가운데가 창 끌기 영역인가 */
const dragAt = (pg) => pg.evaluate(() => {
  const boxes = [...document.querySelectorAll('*')].map((e) => { const c = getComputedStyle(e); return { m: c.getPropertyValue('-webkit-app-region') || c.getPropertyValue('app-region'), v: c.visibility, r: e.getBoundingClientRect() } }).filter((x) => x.v === 'visible' && (x.m === 'drag' || x.m === 'no-drag'))
  const at = (x, y) => { let on = false; for (const b of boxes) if (x >= b.r.left && x < b.r.right && y >= b.r.top && y < b.r.bottom) on = b.m === 'drag'; return on }
  const h = document.querySelector('.chat-hdr .ttl')?.getBoundingClientRect(); const m = document.querySelector('.menu')?.getBoundingClientRect()
  return { header: h ? at(h.left + h.width / 2, 3) : null, edge: m ? at(m.left + 20, m.top + 1) : null, items: [...document.querySelectorAll('.menu button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.trim(), at(r.left + r.width / 2, r.top + r.height / 2)] }) }
})
/** 새 주제 메뉴에서 하나를 골라 그 에이전트의 세션이 열리는지 */
const pick = async (pg, opener, label, vendor, tap) => {
  await pg.evaluate(([s, full]) => { location.hash = `bot=orch&s=${s}${full}` }, [topic.id, tap ? '' : '&full=1']); await wait(500)
  const hit = (loc) => (tap ? loc.tap() : loc.click())
  if (tap) { await pg.locator('[data-orch-more]').tap(); await pg.waitForSelector('.orch-m') }   // PO · 폰의 «새 주제» 는 오케스트레이터 ⋯ 안에 있다
  await hit(pg.locator(opener)); await hit(pg.locator('.menu button', { hasText: label }))
  const sid = async () => /s=(s_[a-z0-9]+)/.exec(await pg.evaluate(() => location.hash))?.[1]
  const moved = await until(async () => { const s = await sid(); return !!s && s !== topic.id })
  const s = await sid(); const made = await until(async () => (await api('/bots/orch/sessions')).some((x) => x.id === s && x.vendor === vendor))
  return { label, moved, made, closed: (await pg.locator('.menu').count()) === 0 }
}
const good = (r) => r.moved && r.made && r.closed
try {
  // ── 데스크톱 (맥 앱 모양) ──
  const pg = await br.newPage({ viewport: { width: 1500, height: 850 } }); const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); window.folderbotDesktop = {} })
  await pg.goto(base + `/#bot=orch&full=1&s=${topic.id}`); await pg.waitForSelector('.app.desktop [data-new-topic]', { timeout: 15000 }); await wait(600)
  // 메뉴 뒤에 끌기 영역을 깐다 — Dave 맥북에서 항목 자리까지 끌기로 잡힌 상태
  await pg.evaluate(() => { const d = document.createElement('div'); d.id = 'fd-band'; d.style.cssText = 'position:fixed;left:0;right:0;top:0;height:200px;pointer-events:none;-webkit-app-region:drag'; document.body.prepend(d) })
  await pg.click('[data-new-topic]'); await pg.waitForSelector('.menu'); await wait(200)
  const withBand = await dragAt(pg)
  await pg.evaluate(() => document.getElementById('fd-band').remove())
  const plain = await dragAt(pg)
  await pg.mouse.click(700, 500); await until(async () => !(await pg.locator('.menu').count()), 1500)   // MA · «취소» 는 뺐다 — 바깥을 누르면 닫힌다
  // 머리줄 빈자리는 여전히 창을 끈다 · 메뉴 위 가장자리(머리줄과 겹친다)와 항목은 끌기가 아니다
  out.drag = { withBand, plain, ok: withBand.items.length === 2 && withBand.items.every(([, d]) => !d) && plain.header === true && plain.edge === false }
  out.desk = [await pick(pg, '[data-new-topic]', 'Claude Code', 'claude'), await pick(pg, '[data-new-topic]', 'Codex', 'codex')]
  out.deskErrs = errs; await pg.close()
  // ── 폰 (390) ──
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); await ph.addInitScript(() => localStorage.setItem('folderbot:token', 'x'))
  await ph.goto(base + `/#bot=orch&s=${topic.id}`); await ph.waitForSelector('[data-orch-more]', { timeout: 15000 }); await wait(600)
  out.phone = [await pick(ph, '[data-new-topic]', 'Claude Code', 'claude', true), await pick(ph, '[data-new-topic]', 'Codex', 'codex', true)]
  await ctx.close()
  ok = out.drag.ok && out.desk.every(good) && out.phone.every(good) && !errs.length
  console.log(JSON.stringify({ ok, ...out }, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill(); for (const d of [root, data, fbHome, claudeCfg]) { try { rmSync(d, { recursive: true, force: true }) } catch { /* 호스트가 막 닫히는 중 */ } } }
process.exit(ok ? 0 : 1)
