// UN · 통합 화면 4단계 (2026-12-26 Dave «폴더 > 할일 > 문서 > 대화» · docs/PRD.md §4.9) — 파일은 고른 폴더 바로 아래 · 할 일 칸은 목록/시간표/둘 다 · 목록에서 시간표로 끌기. 실패면 exit 1.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const t = (n) => mkdtempSync(join(tmpdir(), n))
const root = t('fb-uv-'), R = '2. Area/제품_시험', p2 = (n) => String(n).padStart(2, '0'), N = new Date(), today = `${N.getFullYear()}-${p2(N.getMonth() + 1)}-${p2(N.getDate())}`
for (const d of ['0. Inbox', '1. Projects/둘째', `${R}/02_작업`, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, R, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, '1. Projects/둘째/CLAUDE.md'), '# x\n'); writeFileSync(join(root, '1. Projects/둘째/todo.md'), `# todo\n\n## 할 일\n- [ ] 다른 폴더 일 ⏳ ${today} <!-- at:16:00 -->\n`); writeFileSync(join(root, R, 'readme.md'), '# 시험\n'); writeFileSync(join(root, R, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 원래 있던 일\n- [ ] 견적서 보내기 ⏳ ${today} <!-- at:14:00 -->\n\n## 완료\n`)
const DOC = '02_작업/강의안.md'
writeFileSync(join(root, R, DOC), '# 강의안\n\n## 준비물\n- [ ] 문서 속 일 <!-- t:abcd1234 -->\n- [x] 어댑터\n\n## 할 일\n\n끝 문단\n')
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: t('fb-ch-'), FOLDERBOT_DATA: t('fb-cd-'), FOLDERBOT_NO_AUTH: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', CLAUDE_CONFIG_DIR: t('fb-cc-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs') }
const PORT = 7486, base = `http://127.0.0.1:${PORT}`
execFileSync('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' })
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(150) } }
const bot = (await api('/bots/start', { rel: R })).j, two = (await api('/bots/start', { rel: '1. Projects/둘째' })).j
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] })
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const errs = []
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const open = async (o) => {
  const pg = await br.newPage(o); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.waitForSelector(o.isMobile ? '.app.phone' : '.composer .cin'); await wait(500); return pg
}
const file = (p = DOC) => readFileSync(join(root, R, p), 'utf8'), lineOf = (s, p) => file(p).split('\n').find((l) => l.includes(s)) ?? ''
const endOf = (pg, s) => pg.evaluate((s) => { const v = window.__fbEditor, d = v.state.doc; for (let n = 1; n <= d.lines; n++) if (d.line(n).text.includes(s)) { v.dispatch({ selection: { anchor: d.line(n).to } }); v.focus(); return d.line(n).text } return null }, s)
const shown = (pg, s) => pg.evaluate((s) => { const e = [...document.querySelectorAll('.cm-line')].find((x) => x.textContent.includes(s)); return e ? { text: e.innerText.replace(/\n/g, ' '), cls: e.className, chip: e.querySelector('.lp-when')?.textContent ?? null, raise: !!e.querySelector('.lp-raise') } : null }, s)
const ID = /<!-- t:[a-z0-9]{8} -->/
try {
  const pg = await open({ viewport: { width: 1600, height: 950 } }); const sh = async (n) => { if (process.env.SHOT) { await wait(250); await pg.screenshot({ path: `${process.env.SHOT}/${n}.png` }) } }
  // ── 폴더를 고르면 할 일 · 문서 · 봇이 함께 선다 — 문서 칸은 그 폴더의 readme.md ──
  const tabsNow = () => pg.evaluate(() => [...document.querySelectorAll('.docwrap .tab')].map((e) => e.textContent.trim())), docShown = () => pg.$('.docwrap')
  ok('처음 고른 폴더 — 문서 칸에 안내문(readme.md)', !!(await pg.waitForSelector('.docwrap .cm-content', { timeout: 6000 }).catch(() => null)) && (await tabsNow()).join() === 'readme.md', await tabsNow()); ok('자판은 안 빼앗는다', await pg.evaluate(() => !document.activeElement?.closest('.docwrap')))
  await sh('통합-폴더를-고르면')
  await pg.click('.sortb'); await pg.waitForSelector('.menu.sortm'); await wait(200); { const q = await pg.locator('.docwrap .cm-content').boundingBox(); await pg.mouse.click(q.x + q.width / 2, q.y + q.height / 2) } await wait(300); ok('문서 본문을 눌러도 열린 메뉴가 닫힌다', !(await pg.$('.menu.sortm')))
  await pg.click(`.brow[data-id="${two.id}"]`); await wait(900); ok('안내문이 없는 폴더는 두 칸 그대로', !(await docShown())); await pg.click(`.brow[data-id="${bot.id}"]`); await pg.waitForSelector('.docwrap .cm-content')
  await pg.keyboard.press('Meta+Shift+d'); await wait(300); ok('⌘⇧D 로 닫는다', !(await docShown())); await pg.click(`.brow[data-id="${two.id}"]`); await wait(500); await pg.click(`.brow[data-id="${bot.id}"]`); await wait(900); ok('닫은 폴더는 다시 골라도 닫힌 채', !(await docShown())); await pg.reload(); await pg.waitForSelector('.composer .cin'); await wait(900); ok('다시 켜도 닫힌 채', !(await docShown()))
  await pg.keyboard.press('Meta+Shift+d'); ok('⌘⇧D 로 다시 연다', !!(await pg.waitForSelector('.docwrap .cm-content', { timeout: 4000 }).catch(() => null)))
  await pg.locator('.docwrap .tab .x').first().click(); await wait(900); ok('탭을 다 닫으면 닫힌 채', !(await docShown())); await pg.keyboard.press('Meta+Shift+d'); ok('탭이 없을 때 ⌘⇧D 는 안내문을 편다', !!(await pg.waitForSelector('.docwrap .cm-content', { timeout: 4000 }).catch(() => null)) && (await tabsNow()).join() === 'readme.md', await tabsNow())
  // ── 파일은 고른 폴더 아래 ──
  await pg.waitForSelector('.rfiles .trow[data-rel="readme.md"]')
  ok('고른 폴더 줄 바로 아래에 그 폴더의 파일', await pg.evaluate((id) => document.querySelector(`.brow[data-id="${id}"]`).nextElementSibling?.classList.contains('rfiles') && document.querySelectorAll('.rfiles').length === 1, bot.id)); ok('할 일 칸에는 파일이 없다', !(await pg.$('.panel .trow')))
  await pg.click(`.brow[data-id="${two.id}"]`); await wait(700); ok('다른 폴더를 고르면 그 아래로 옮겨 간다', await pg.evaluate((id) => document.querySelector(`.brow[data-id="${id}"]`).nextElementSibling?.classList.contains('rfiles') && document.querySelectorAll('.rfiles').length === 1 && !document.querySelector('.rfiles .trow[data-rel="readme.md"]'), two.id))
  await pg.click(`.brow[data-id="${bot.id}"]`); await pg.waitForSelector('.rfiles .trow[data-rel="readme.md"]')
  await pg.click('.rfiles .sech'); await wait(200); ok('파일은 접힌다', !(await pg.$('.rfiles .trow'))); await pg.reload(); await pg.waitForSelector('.composer .cin'); await wait(600); ok('접은 것을 기억한다', !(await pg.$('.rfiles .trow')))
  await pg.evaluate(() => window.dispatchEvent(new CustomEvent('fb:reveal', { detail: { rel: '02_작업/강의안.md', file: true } }))); await pg.click('.rfiles .sech'); await pg.waitForSelector('.rfiles .trow')
  await pg.keyboard.press('Meta+b'); await wait(400); ok('왼쪽을 접으면 띠에 파일 단추', !!(await pg.$('.strip.left [aria-label="파일"]')) && !(await pg.$('.rfiles'))); await pg.click('.strip.left [aria-label="파일"]'); ok('누르면 폴더와 파일이 펴진다', !!(await pg.waitForSelector('.rfiles .trow', { timeout: 3000 }).catch(() => null)))
  // ── 할 일 칸 보는 법 셋 ──
  ok('처음은 목록 · 할 날과 시각이 보인다', await pg.evaluate(() => document.querySelector('[data-look="list"]').getAttribute('aria-pressed') === 'true' && [...document.querySelectorAll('.panel .todo')].some((e) => /견적서 보내기/.test(e.textContent) && e.querySelector('.dwhen')?.textContent === '14:00' && e.closest('[data-g="today"]')))); await sh('통합-목록')
  const foot = await pg.evaluate(() => { const f = document.querySelector('.panel .tfoot').getBoundingClientRect(), t = document.querySelector('.panel .tdwrap').getBoundingClientRect(); return { d: Math.abs(f.bottom - t.bottom), n: document.querySelectorAll('.panel .addbtn:not(.more)').length } }); ok('적는 줄은 칸 바닥에 하나', foot.d <= 1 && foot.n === 1, foot)
  const drg = async (from, to) => { const a = await from.boundingBox(), b = await to.boundingBox(); await pg.mouse.move(a.x + 80, a.y + a.height / 2); await pg.mouse.down(); await pg.mouse.move(a.x + 90, a.y + a.height / 2 + 6, { steps: 3 }); await pg.mouse.move(b.x + 90, b.y + b.height / 2, { steps: 8 }); await wait(120); await pg.mouse.up() }
  await drg(pg.locator('.panel .todo', { hasText: '원래 있던 일' }), pg.locator('[data-g="today"] .tsec')); await until(() => /⏳/.test(lineOf('원래 있던 일', 'todo.md'))); ok('«오늘» 에 놓으면 할 날이 오늘', new RegExp(`⏳ ${today}`).test(lineOf('원래 있던 일', 'todo.md')) && !!(await pg.waitForSelector('[data-g="today"] .todo:has-text("원래 있던 일")', { timeout: 3000 }).catch(() => null)), lineOf('원래 있던 일', 'todo.md')); await sh('통합-오늘-묶음')
  await pg.locator('.toast button', { hasText: '되돌리기' }).click(); await until(() => !/⏳/.test(lineOf('원래 있던 일', 'todo.md'))); ok('되돌리면 날짜가 다시 없다', !/⏳/.test(lineOf('원래 있던 일', 'todo.md')))
  await pg.click('.panel .tfoot .addbtn'); await pg.keyboard.type('바닥에서 적음'); await pg.keyboard.press('Enter'); await until(() => /바닥에서 적음/.test(lineOf('바닥에서 적음', 'todo.md') ?? '')); ok('바닥에서 적으면 todo.md 로', /- \[ \] 바닥에서 적음/.test(lineOf('바닥에서 적음', 'todo.md') ?? '')); await pg.keyboard.press('Escape'); await wait(200)
  await pg.click('[data-look="cal"]'); await pg.waitForSelector('.panel .blk[data-kind="t"]'); ok('시간표만 — 다른 폴더의 일은 한 발 물러난다', await pg.evaluate(() => { const b = [...document.querySelectorAll('.panel .blk[data-kind="t"]')]; return !document.querySelector('.panel .todo') && b.length === 2 && b.filter((e) => e.classList.contains('oth')).length === 1 })); await sh('통합-시간표')
  await pg.click('[data-look="both"]'); await pg.waitForSelector('.panel .todo'); await pg.reload(); await pg.waitForSelector('.panel .blk'); await pg.waitForSelector('.dtodo'); ok('둘 다 · 다시 켜도 그대로', await pg.evaluate(() => document.querySelector('[data-look="both"]').getAttribute('aria-pressed') === 'true' && !!document.querySelector('.panel .todo'))); await sh('통합-둘다')
  const fit = await pg.evaluate(() => { const p = document.querySelector('.panel').getBoundingClientRect(), f = document.querySelector('.panel .ftime').getBoundingClientRect(), t = document.querySelector('.panel .tdwrap').getBoundingClientRect(), b = document.querySelector('.panel .ptools').getBoundingClientRect(); return { a: Math.abs(t.bottom - f.top) < 2, b: Math.abs(f.bottom - b.top) < 2, w: document.querySelector('.panel').scrollWidth <= p.width + 1, h: f.height } }); ok('두 칸이 꽉 찬다 · 옆으로 안 넘친다', fit.a && fit.b && fit.w && fit.h > 300, fit)
  // ── 끌기 ──
  const at = async (h) => { await pg.evaluate((h) => { const g = document.querySelector('.panel .tg-col'), s = g.closest('.tg-sc') ?? g.parentElement; let e = g; while (e && !(e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; if (e) e.scrollTop = g.getBoundingClientRect().height / 24 * (h - 1.5) }, h); await wait(150); const b = await pg.locator('.panel .tg-col').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 24 * h + 2 } }
  const dragTo = async (loc, p) => { const f = await loc.boundingBox(); await pg.mouse.move(f.x + 80, f.y + f.height / 2); await pg.mouse.down(); await pg.mouse.move(f.x + 90, f.y + f.height / 2 + 12, { steps: 3 }); await pg.mouse.move(p.x, p.y, { steps: 8 }); await wait(120); await pg.mouse.up() }
  await dragTo(pg.locator('.panel .todo', { hasText: '원래 있던 일' }), await at(10)); await until(() => /at:/.test(lineOf('원래 있던 일', 'todo.md'))); ok('todo.md 줄을 끌어 놓으면 그 시각', new RegExp(`⏳ ${today} <!-- at:(09:45|10:00|10:15) -->`).test(lineOf('원래 있던 일', 'todo.md')), lineOf('원래 있던 일', 'todo.md'))
  await dragTo(pg.locator('.dtodo', { hasText: '문서 속 일' }), await at(11)); await until(() => /at:/.test(lineOf('문서 속 일'))); ok('문서에 적은 일도 끌어 놓는다', new RegExp(`⏳ ${today} <!-- at:(10:45|11:00|11:15) -->`).test(lineOf('문서 속 일')), lineOf('문서 속 일')); await sh('통합-끌어-놓은-뒤')
  const bl = pg.locator('.panel .blk', { hasText: '원래 있던 일' }), tb = await pg.locator('.panel .tdwrap').boundingBox(); await bl.scrollIntoViewIfNeeded(); await dragTo(bl, { x: tb.x + 100, y: tb.y + 60 }); await until(() => !/at:/.test(lineOf('원래 있던 일', 'todo.md'))); ok('목록으로 끌어올리면 시각이 빠진다', !/at:/.test(lineOf('원래 있던 일', 'todo.md')) && /⏳/.test(lineOf('원래 있던 일', 'todo.md')), lineOf('원래 있던 일', 'todo.md'))
  await pg.locator('.toast button', { hasText: '되돌리기' }).click(); await until(() => /at:/.test(lineOf('원래 있던 일', 'todo.md'))); ok('알림의 [되돌리기] 로 되돌린다', /at:/.test(lineOf('원래 있던 일', 'todo.md')), lineOf('원래 있던 일', 'todo.md'))
  await pg.locator('.lk-t button').click(); ok('전체 — 모든 폴더의 할 일', !!(await pg.waitForSelector('.planner', { timeout: 4000 }).catch(() => null)))
  // ── 중간 폭 · 서랍 ──
  await pg.setViewportSize({ width: 1000, height: 800 }); await pg.goto(`${base}/#bot=${bot.id}`); await wait(700); await pg.locator('.dock [title="파일"]').click(); ok('중간 폭 — 독의 파일은 왼쪽 서랍', !!(await pg.waitForSelector('.drawer.left.open .rfiles .trow', { timeout: 4000 }).catch(() => null))); await pg.close()
  // ── 폰은 종전대로 ──
  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await ph.locator('[data-tab="files"]').tap(); ok('폰 — 폴더 탭에 파일', !!(await ph.waitForSelector('.panel .trow[data-rel="readme.md"]', { timeout: 5000 }).catch(() => null)) && !(await ph.$('.rfiles'))); await ph.locator('[data-tab="todo"]').tap(); await wait(500); ok('폰 — 할 일 탭은 목록 하나', !(await ph.$('.panel .lk')) && !!(await ph.$('[data-doctodos]')))
  { // 한 목록인데 할 일은 동그라미 · 문서에 적은 일은 네모였다 — 모양 · 크기 · 왼쪽 자리 · 글씨 자리가 같아야 한다
    const m = await ph.evaluate(() => { const at = (r, b, t) => { const e = document.querySelector(r), x = e?.querySelector(b), y = e?.querySelector(t); if (!x || !y) return null; const q = x.getBoundingClientRect(), c = getComputedStyle(x); return { w: Math.round(q.width), h: Math.round(q.height), x: Math.round(q.x), rad: c.borderTopLeftRadius, tx: Math.round(y.getBoundingClientRect().x), fs: getComputedStyle(y).fontSize } }; return { a: at('.panel .ptodo', '.ring', '.tt'), b: at('.panel .dtodo', '.bx', '.tt') } })
    ok('폰 — 할 일과 문서에 적은 일이 같은 모양', m.a && m.b && JSON.stringify(m.a) === JSON.stringify(m.b), m)
  }
  if (process.env.SHOT) await ph.screenshot({ path: `${process.env.SHOT}/폰-할-일-탭.png` })
  ok('화면 오류 0', !errs.length, errs)
} catch (e) { bad++; if (process.env.SHOT) for (const p of br.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${process.env.SHOT}/멈춘-곳.png` }); console.error('ERR', e); console.log(file()) } finally { await br.close(); host.kill() }
console.log(bad ? `\n🔴 ${bad}개` : '\n✅ 통합 화면 모두 통과'); process.exit(bad ? 1 : 0)
