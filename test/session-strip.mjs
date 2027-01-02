/**
 * ═══ 프로젝트의 대화 목록 (OT · 2027-01-02 «할 일 하나에 대화 하나») ══════════════════════════
 *
 * 채팅 머리줄 아래의 탭 줄(2026-11-13 Dave 카드)은 걷어냈다 — 대화는 할 일에서 열고, 프로젝트의 대화 전부는 «할 일» 탭 맨 아래 «대화» 묶음에 선다.
 *   S1 데스크톱 — 대화 셋과 ＋ · 지금 보는 대화가 짚인다 · 채팅 위에 탭 줄이 없다
 *   S2 두 번 누르면 그 자리에서 이름을 고친다(⏎ 저장 · 호스트 값) · 올리면 ✕ — 지우고 «되돌리기»
 *   S3 자동화 대화는 «자동화 N» 아래에 접혀 있고 개수에 안 든다
 *   S4 대화가 많아도 가로로 안 넘치고 끝까지 닿는다 · 고르면 열리고 짚인다
 *   S5 창이 좁아도 한 줄씩
 *   S6 폰 — 프로젝트 «할 일» 탭 아래(줄 44px) · 누르면 열리고 ‹ 로 돌아온다
 *   S7 갈아탄 옛 채널은 «지난 채널 N» 한 줄로 접힌다 — 맥 · 폰 · 하나뿐이면 안 접고 · 보고 있으면 펼친다
 *   S8 AI 가 둘이면 ＋ 가 고르게 한다
 *
 * 제 호스트를 따로 띄운다(임시 볼트 · 제 포트 · 인증 끔). 스모크가 불러 쓰고(`sessionStrip`), 혼자서도 돈다(`node test/session-strip.mjs` · 먼저 `npm run build`).
 */
import { spawn, execSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { phoneTab } from './fixtures/phone.mjs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const must = (cond, msg) => { if (!cond) throw new Error(msg) }

export async function sessionStrip({ br, check, port = 7483, shots = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'fb-ss-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-ss-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-ss-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-ss-cc-'))
  for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
  writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
  writeFileSync(join(root, '3. Area/제품_Rondo/todo.md'), '- [ ] 할 일 하나: 설명\n')
  const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_NO_AUTH: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: join(process.cwd(), 'test/fixtures/no-such-codex'), CLAUDE_CONFIG_DIR: claudeCfg }
  const base = `http://127.0.0.1:${port}`
  execSync(`node bin/folderbot.mjs init ${JSON.stringify(root)}`, { env, stdio: 'ignore' })
  let out = ''
  const boot = () => { const h = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(port)], { env }); h.stdout.on('data', (d) => { out += d }); h.stderr.on('data', (d) => { out += d }); return h }
  let host = boot()
  const api = async (p, body, method) => { const r = await fetch(base + '/api' + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${p} → ${r.status} ${JSON.stringify(j).slice(0, 120)}`); return j }
  try {
    let up = false; for (let i = 0; i < 80 && !up; i++) { try { await fetch(base + '/api/health'); up = true } catch { await wait(150) } }
    must(up, '검사 전제 깨짐 — 호스트가 안 떴다 ' + out.slice(-200))
    const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
    await api(`/bots/${bot.id}/routines`, { routines: [{ name: '아침 정리', cron: '0 9 * * *', prompt: '훑어 줘' }] }, 'PUT')
    const s1 = await api(`/bots/${bot.id}/sessions`, { name: '첫 대화' }); await api(`/bots/${bot.id}/sessions`, { name: '둘째 대화' }); await api(`/bots/${bot.id}/sessions`, { name: '셋째 대화' })
    const isAuto = (x) => !x.adopted && !!(x.comm || x.exComm || x.channel || x.exChannel || x.routine || x.delegated)
    const list = () => api(`/bots/${bot.id}/sessions`)
    if (!br) return

    const BOX = '[data-g="p-talk"]', ROW = `${BOX} .srow[data-sid]:not(.auto)`
    const pg = await br.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const perrs = []; pg.on('pageerror', (e) => perrs.push(e.message))
    await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
    await pg.goto(`${base}/#bot=${bot.id}&s=${s1.id}`)
    await pg.waitForSelector('.composer', { timeout: 10000 })
    await pg.waitForSelector(ROW, { timeout: 5000 })
    await wait(600)
    const rows = (p = pg) => p.evaluate(({ BOX, ROW }) => {
      const el = document.querySelector(BOX); if (!el) return null
      const rs = [...document.querySelectorAll(ROW)], col = el.closest('.panel')
      return { names: rs.map((r) => r.querySelector('.n')?.textContent ?? ''), on: el.querySelector('.srow.on .n')?.textContent ?? null, n: el.querySelector('.wg-h')?.textContent ?? '', add: !!el.querySelector('.srow.sadd'), autoN: el.querySelector('.srow.autoh .m')?.textContent ?? null, autoRows: el.querySelectorAll('.srow.auto').length, minH: Math.min(...rs.map((r) => Math.round(r.getBoundingClientRect().height))), sw: col.scrollWidth, cw: col.clientWidth, docSw: document.documentElement.scrollWidth, vw: innerWidth }
    }, { BOX, ROW })
    const until = async (f, msg, ms = 5000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return; await wait(100) } throw new Error('기다리다 끝남 — ' + msg) }
    const fits = (v) => v.sw <= v.cw + 1 && v.docSw <= v.vw

    await check('S1 데스크톱 — 대화는 프로젝트 «할 일» 탭 맨 아래에 · 셋과 ＋ · 지금 보는 대화가 짚인다 · 채팅 위에 탭 줄이 없다', async () => {
      const v = await rows()
      must(v && v.names.length === 3 && v.add && v.autoN === null && fits(v), '대화 묶음 ' + JSON.stringify(v))
      must(v.on === '첫 대화' && /3/.test(v.n), '지금 보는 대화 · 개수 ' + JSON.stringify(v))
      const o = await pg.evaluate((q) => { const box = document.querySelector(q), td = document.querySelector('.panel .tdwrap'); const r = (e) => e.getBoundingClientRect(); return { strip: !!document.querySelector('.sstrip, .stab'), below: !!td && [...td.querySelectorAll('.todo')].every((t) => r(t).bottom <= r(box).top + 1), titled: document.querySelector('.th .th-t')?.textContent ?? '' } }, BOX)
      must(!o.strip && o.below && o.titled === '첫 대화', '옛 자리가 남았거나 차례가 다르다 ' + JSON.stringify(o))
      if (shots) await pg.screenshot({ path: join(shots, 'strip-1-평소-desktop.png') })
    })

    await check('S2 줄을 두 번 누르면 그 자리에서 이름을 고친다 · 올리면 ✕ — 지우고 «되돌리기»', async () => {
      await pg.dblclick(`${BOX} .srow.on`); await pg.waitForSelector(`${BOX} .srow.edit .rin`, { timeout: 2000 })
      await pg.fill(`${BOX} .srow.edit .rin`, '고친 이름'); await pg.keyboard.press('Enter')
      await until(async () => (await list()).some((x) => x.name === '고친 이름'), '호스트에 이름이 안 바뀌었다')
      await until(async () => (await rows()).names.includes('고친 이름'), '줄 이름이 안 바뀌었다')
      const before = (await rows()).names.length, third = `${BOX} .srow[data-sid]:has(.n:text-is("셋째 대화"))`
      await pg.hover(third); await wait(350)
      must(await pg.$eval(`${third} .del`, (d) => Number(getComputedStyle(d).opacity) > 0.9 && getComputedStyle(d).pointerEvents !== 'none'), '올려도 ✕ 가 안 보인다')
      await pg.click(`${third} .del`)
      await until(async () => (await rows()).names.length === before - 1, '줄이 안 줄었다')
      await pg.waitForSelector('[data-toast-act]', { timeout: 3000 }); await pg.click('[data-toast-act]')
      await until(async () => (await rows()).names.length === before, '되돌리기로 줄이 안 돌아왔다')
    })

    await check('S3 자동화 대화는 «자동화 N» 아래에 접혀 있다 · 누르면 펼치고 다시 누르면 접는다 · 개수에 안 든다', async () => {
      await api(`/bots/${bot.id}/routines/run`, { name: '아침 정리' })
      await until(async () => (await list()).some(isAuto), '루틴 대화가 안 생겼다(검사 전제)')
      const autoN = (await list()).filter(isAuto).length, chatN = (await list()).filter((x) => !isAuto(x)).length
      await until(async () => (await rows()).autoN === String(autoN), '«자동화 N» 줄이 안 섰다')
      const v = await rows(); must(v.names.length === chatN && v.autoRows === 0 && new RegExp(`${chatN}$`).test(v.n.trim()), '자동화가 펼쳐진 채 섰거나 개수에 들었다 ' + JSON.stringify(v))
      await pg.click(`${BOX} .srow.autoh`); await until(async () => (await rows()).autoRows === autoN, '펼쳐도 자동화 줄이 안 보인다')
      if (shots) await pg.screenshot({ path: join(shots, 'strip-3-자동화-desktop.png') })
      await pg.click(`${BOX} .srow.autoh`); await until(async () => (await rows()).autoRows === 0, '다시 눌러도 안 접힌다')
    })

    let many = []
    await check('S4 대화가 많아도 가로로 안 넘치고 끝까지 닿는다 · 고르면 그 대화가 열리고 짚인다', async () => {
      for (const n of ['요약 PRD 를 읽고 정리', '릴리스 노트 초안 쓰기', '가격표 비교와 추천', '화면 캡처 정리', '디자인 리뷰 반영', '폰 푸시 점검', 'Q2·Q5 답 정리', '아주 긴 이름을 가진 대화 — 줄임표로 잘려야 한다. 오른쪽 칸보다 훨씬 더 길게 쓴 이름']) many.push(await api(`/bots/${bot.id}/sessions`, { name: n }))
      const chatN = (await list()).filter((x) => !isAuto(x)).length
      await until(async () => (await rows()).names.length === chatN, '줄이 안 늘었다'); await wait(300)
      const v = await rows(); must(fits(v) && v.minH >= 28, '줄이 넘치거나 눌렸다 ' + JSON.stringify(v))
      if (shots) await pg.screenshot({ path: join(shots, 'strip-4-많음-desktop.png') })
      const last = await pg.$$eval(ROW, (els) => { const e = els[els.length - 1]; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { id: e.dataset.sid, name: e.querySelector('.n').textContent, seen: e.contains(document.elementFromPoint(r.left + 40, r.top + r.height / 2)) } })
      must(last.seen, '마지막 대화까지 굴려지지 않는다')
      await pg.click(`${BOX} .srow[data-sid="${last.id}"]`)
      await until(async () => (await pg.evaluate(() => location.hash)).includes(last.id), '그 대화로 안 갔다')
      await until(async () => (await rows()).on === last.name, '고른 대화가 안 짚인다')
    })

    await check('S5 좁은 창(1100)에서 덮여 열려도 한 줄씩 · 가로 넘침 없음', async () => {
      await pg.setViewportSize({ width: 1100, height: 800 }); await wait(500)
      if (!(await rows())) { await pg.click('.dock .db[title="프로젝트"]', { timeout: 4000 }); await pg.waitForSelector(ROW, { timeout: 3000 }); await wait(400) }   // 좁으면 오른쪽 칸은 독의 «프로젝트» 로 덮여 열린다
      const v = await rows(); must(v && fits(v) && v.minH >= 28 && v.minH <= 40, '좁은 창 ' + JSON.stringify(v))
      if (shots) await pg.screenshot({ path: join(shots, 'strip-5-좁음-desktop.png') })
      must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await pg.close()

    // 2027-01-02 — AI 가 둘이면 고르는 목록이 떠야 하는데, 대화 줄을 프로젝트로 옮기며 그 목록을 안 그려 ＋ 가 아무 일도 안 했다
    await check('S8 AI 가 둘이면 ＋ 가 고르게 한다 — Claude · ChatGPT 목록이 뜨고 고르면 새 대화가 열린다', async () => {
      const p2 = await br.newPage({ viewport: { width: 1440, height: 900 } })
      try {
        await p2.addInitScript(() => { localStorage.setItem('folderbot:token', 'x') })
        await p2.route('**/api/agents', async (r) => { const res = await r.fetch(); const j = await res.json(); const c = j.find((x) => x.id === 'claude'); await r.fulfill({ response: res, json: [c, { ...c, id: 'codex' }] }) })
        await p2.goto(`${base}/#bot=${bot.id}&s=${s1.id}`); await p2.waitForSelector(`${BOX} .srow.sadd`, { timeout: 10000 }); await wait(700)
        const n0 = (await list()).length
        await p2.click(`${BOX} .srow.sadd`); await wait(300)
        const names = await p2.$$eval('.menu button', (els) => els.map((e) => e.textContent.trim()))
        must(names.length >= 2 && names.some((x) => /Claude/.test(x)), '고르는 목록이 안 뜬다 ' + JSON.stringify(names))
        await p2.click('.menu button:has-text("Claude")')
        await until(async () => (await list()).length === n0 + 1, '고른 뒤에도 새 대화가 안 생겼다')
      } finally { await p2.close() }
    })

    await check('S6 폰 — 프로젝트 «할 일» 탭 아래에 대화 줄(44px) · 누르면 그 대화가 열리고 머리에 이름 · ‹ 로 돌아온다', async () => {
      const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
      const ph = await ctx.newPage(); const errs = []; ph.on('pageerror', (e) => errs.push(e.message))
      try {
        await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
        await ph.goto(`${base}/#bot=${bot.id}&s=${s1.id}`)
        await ph.waitForSelector('.th.ph .th-t', { timeout: 10000 }); await wait(500)
        const h = await ph.evaluate(() => ({ strip: !!document.querySelector('.sstrip'), t: document.querySelector('.th.ph .th-t')?.textContent, sw: document.documentElement.scrollWidth, vw: innerWidth }))
        must(!h.strip && h.t === '고친 이름' && h.sw <= h.vw, '폰 머리줄 ' + JSON.stringify(h))
        if (shots) await ph.screenshot({ path: join(shots, 'strip-6-머리줄-phone.png') })
        await phoneTab(ph, bot.id, 'todo'); await ph.waitForSelector(ROW, { timeout: 3000 }); await wait(300)
        const g = await rows(ph); must(g.minH >= 44 && g.add && g.autoN && fits(g), '대화 묶음 ' + JSON.stringify(g))
        const target = many[0]; await ph.$eval(`${BOX} .srow[data-sid="${target.id}"]`, (e) => e.scrollIntoView({ block: 'center' })); await wait(300)
        if (shots) await ph.screenshot({ path: join(shots, 'strip-6-대화-phone.png') })
        await ph.tap(`${BOX} .srow[data-sid="${target.id}"]`)
        await ph.waitForFunction((n) => document.querySelector('.th.ph .th-t')?.textContent === n, target.name, { timeout: 4000 })
        await ph.locator('[data-th-back]:visible').first().tap(); await ph.waitForSelector(`${ROW}`, { state: 'visible', timeout: 4000 })
        must(!errs.length, '화면 오류 ' + errs.join(' | '))
      } finally { await ctx.close() }
    })

    await check('S7 갈아탄 옛 채널은 «지난 채널 N» 한 줄로 접힌다 — 맥 · 폰 · 하나뿐이면 안 접고 · 보고 있으면 펼친다', async () => {
      // 옛 채널은 7일 · 10만 토큰을 지나야 생긴다 → 호스트를 멈추고 세션 파일을 옛 채널로 바꾼 뒤 다시 켠다
      const mk = async (n) => (await api(`/bots/${bot.id}/sessions`, { name: n })).id
      const now = await mk('이네이트 채널'), old = [await mk('이네이트 채널 · ~12/7'), await mk('이네이트 채널 · ~12/14'), await mk('이네이트 채널 · ~12/21')]
      const files = () => readdirSync(data, { recursive: true }).map(String).filter((f) => f.endsWith('.json'))
      const rewrite = async (ids, f) => {
        const gone = new Promise((r) => host.once('exit', r)); host.kill(); await gone
        for (const id of ids) { const p = files().find((x) => x.endsWith(`${id}.json`)); must(p, `검사 전제 깨짐 — 대화 파일이 없다 ${id}`); const j = JSON.parse(readFileSync(join(data, p), 'utf8')); f(j); writeFileSync(join(data, p), JSON.stringify(j)) }
        host = boot(); let on = false; for (let i = 0; i < 80 && !on; i++) { try { await fetch(base + '/api/health'); on = true } catch { await wait(150) } }
        must(on, '검사 전제 깨짐 — 다시 켠 호스트가 안 떴다')
      }
      const past = (j) => { j.exChannel = true; j.adopted = undefined; j.named = true }
      const names = (pg, box) => pg.$$eval(`${box} .srow.auto .n`, (els) => els.map((e) => e.textContent))
      const open = async (sid, vp) => {
        const ctx = await br.newContext(vp); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
        await p.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
        await p.goto(`${base}/#bot=${bot.id}&s=${sid}`); await p.waitForSelector('.composer', { timeout: 10000 }); await wait(500); return p
      }
      const mac = { viewport: { width: 1440, height: 900 } }, phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }

      await rewrite([old[0]], past)
      const one = await open(s1.id, mac)
      await one.waitForSelector(`${BOX} .srow.autoh`); await one.click(`${BOX} .srow.autoh`); await wait(200)
      must(!(await one.$(`${BOX} [data-past]`)) && (await names(one, BOX)).includes('이네이트 채널 · ~12/7'), '옛 채널이 하나뿐인데 접었다')
      await one.context().close()

      await rewrite(old.slice(1), past)
      for (const [vp, box, tag] of [[mac, BOX, 'desktop'], [phone, BOX, 'phone']]) {
        const p = await open(s1.id, vp)
        if (tag === 'phone') await phoneTab(p, bot.id, 'todo'); await p.waitForSelector(`${box} .srow.autoh`)
        if (await p.getAttribute(`${box} .srow.autoh`, 'aria-expanded') !== 'true') await p.click(`${box} .srow.autoh`)
        await p.waitForSelector(`${box} [data-past]`, { timeout: 3000 }); await wait(400)
        const v = await p.evaluate((b) => { const r = document.querySelector(`${b} [data-past]`); const m = document.querySelector(b); return { t: r.querySelector('.n').textContent, n: r.querySelector('.m').textContent, ex: r.getAttribute('aria-expanded'), h: Math.round(r.getBoundingClientRect().height), sw: m.scrollWidth, cw: m.clientWidth } }, box)
        must(v.t === '지난 채널' && v.n === '3' && v.ex === 'false' && v.sw <= v.cw && (tag !== 'phone' || v.h >= 44), `${tag} 줄 ` + JSON.stringify(v))
        must(!(await names(p, box)).some((x) => /~12\//.test(x)), `${tag} 접었는데 옛 채널이 보인다`)
        if (shots) { await p.$eval(`${box} [data-past]`, (e) => e.scrollIntoView({ block: 'nearest' })); await wait(200); await p.screenshot({ path: join(shots, `strip-7-접힘-${tag}.png`) }) }
        await p.click(`${box} [data-past]`); await wait(250)
        must((await names(p, box)).filter((x) => /~12\//.test(x)).length === 3, `${tag} 펼쳐도 옛 채널이 다 안 보인다`)
        if (shots) { await p.$eval(`${box} .srow:last-of-type`, (e) => e.scrollIntoView({ block: 'nearest' })); await wait(200); await p.screenshot({ path: join(shots, `strip-7-펼침-${tag}.png`) }) }
        await p.click(`${box} [data-past]`); await wait(200)
        must(!(await names(p, box)).some((x) => /~12\//.test(x)), `${tag} 다시 눌러도 안 접힌다`)
        must(!p.errs.length, '화면 오류 ' + p.errs.join(' | ')); await p.context().close()
      }

      const at = await open(old[1], mac)
      await at.waitForSelector(`${BOX} [data-past]`, { timeout: 3000 }); await wait(200)
      const f = await at.$eval(`${BOX} [data-past]`, (e) => ({ ex: e.getAttribute('aria-expanded'), off: e.disabled }))
      must(f.ex === 'true' && f.off && !!(await at.$(`${BOX} .srow.on[data-sid="${old[1]}"]`)), '보고 있는 옛 채널이 접혔다 ' + JSON.stringify(f))
      await at.context().close()
      must((await list()).some((x) => x.id === now), '지금 채널이 사라졌다')
    })
  } finally { host.kill() }
}

// ── 혼자 돌 때 ─────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let red = 0, green = 0, br = null
  try { const { chromium } = await import('playwright-core'); br = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] }) } catch (e) { console.log('(화면 검사를 못 돈다 — 브라우저 없음:', String(e.message ?? e).split('\n')[0], ')'); process.exit(1) }
  try { await sessionStrip({ br, shots: 'test/tmp', check: async (name, f) => { try { await f(); green++; console.log('✓', name) } catch (e) { red++; console.log('✗', name, '—', String(e.message ?? e).split('\n')[0]) } } }) } catch (e) { red++; console.log('✗', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')) }
  await br.close()
  console.log(`\n${red ? '🔴' : '✅'} 대화 목록 — ✓ ${green} · ✗ ${red}`); process.exit(red ? 1 : 0)
}
