// DW · 문서 넓게 보기와 글 폭 (2026-12-27 Dave «확장을 누를 때 화면이 안 보여» · «가로폭 맞춤이 기본») — docs/PRD.md §4.9. 실패면 exit 1.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), t = (n) => mkdtempSync(join(tmpdir(), n))
const root = t('fb-wv-'), R = '2. Area/제품_시험'
for (const d of ['0. Inbox', '1. Projects', R, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const para = '일정 알림은 구글 캘린더가 울리는 것과 폴더봇이 울리는 것 가운데 하나만 켜야 두 번 울리지 않는다. 그래서 설정에서 어느 쪽이 울릴지 한 번만 고르고, 그 뒤로는 일정마다 정한 시각을 그대로 따른다. 폰에는 푸시로, 맥에는 배너로 보낸다. '
writeFileSync(join(root, R, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, R, 'todo.md'), '# todo\n\n- [ ] 하나\n'); writeFileSync(join(root, R, 'readme.md'), `# 시험\n\n${para.repeat(3)}\n`)
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: t('fb-ch-'), FOLDERBOT_DATA: t('fb-cd-'), FOLDERBOT_NO_AUTH: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', CLAUDE_CONFIG_DIR: t('fb-cc-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs') }
const PORT = 7493, base = `http://127.0.0.1:${PORT}`
execFileSync('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' })
const api = async (p, body) => (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json()
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(150) } }
const bot = await api('/bots/start', { rel: R })
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] })
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const errs = []
const open = async (o) => {
  const pg = await br.newPage(o); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark'); if (!localStorage.getItem('fb:docw')) localStorage.setItem('fb:docw', '0') })
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.waitForSelector(o.isMobile ? '.app.phone' : '.composer .cin'); await wait(500)
  await pg.evaluate(() => [...document.querySelectorAll('.trow')].find((e) => /readme\.md/.test(e.textContent))?.click()); await wait(700); return pg
}
const look = (pg) => pg.evaluate(() => {
  const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return getComputedStyle(e).visibility === 'hidden' ? null : { x: Math.round(b.left), w: Math.round(b.width) } }
  const c = document.querySelector('.docwrap .cm-content'), s = document.querySelector('.docwrap .cm-scroller')
  return { alive: !!document.querySelector('.cols'), doc: r('.docwrap'), chat: r('.col.chat'), left: r('.col.side.left, .strip.left'), todo: r('.rpwrap'), strip: r('[data-chatstrip]'), text: c?.getBoundingClientRect().width ?? 0, room: s ? s.clientWidth - 64 : 0, line: document.querySelector('.docwrap .cm-line')?.getBoundingClientRect().width ?? 0, vw: innerWidth, sw: document.documentElement.scrollWidth }
})
const BIG = '.docwrap .acts .ib:first-child'
try {
  for (const w of [1728, 1500, 1280]) {
    const pg = await open({ viewport: { width: w, height: 900 } }), a = await look(pg)
    if (w === 1728) { ok('글이 문서 칸 너비를 다 쓴다(맞춤이 기본)', a.room > 520 && Math.abs(a.text - a.room) <= 2, a) }
    await pg.click('.composer .cin'); await pg.keyboard.type('치던 글'); await pg.evaluate(() => { const c = document.querySelector('.col.chat'); if (c) c.__same = 1 })
    await pg.click(BIG); await wait(400); const b = await look(pg)
    ok(`${w} · 넓게를 눌러도 화면이 산다`, b.alive, errs); if (!b.alive) { await pg.close(); continue }
    ok(`${w} · 대화만 띠로 접히고 폴더 · 할 일은 그대로`, !b.chat && b.strip?.w === 44 && b.left.w === a.left.w && b.todo.w >= a.todo.w && b.doc.w > a.doc.w + 200 && b.strip.x + 44 === b.vw, { a, b }); ok(`${w} · 가로로 넘치지 않는다`, b.sw <= b.vw, b)
    if (w === 1728) await pg.screenshot({ path: 'test/tmp/docwide-on.png' }).catch(() => {})
    await pg.keyboard.press('Escape'); await wait(300); let c = await look(pg); ok(`${w} · ⎋ 로 원래대로`, c.doc.w === a.doc.w && c.chat?.w === a.chat.w && !c.strip, c)
    ok(`${w} · 대화 칸이 그대로 — 치던 글이 산다`, await pg.evaluate(() => !!document.querySelector('.col.chat').__same && /치던 글/.test(document.querySelector('.composer .cin').textContent || document.querySelector('.composer .cin').value || '')))
    await pg.click(BIG); await wait(250); await pg.click(BIG); await wait(250); c = await look(pg); ok(`${w} · 같은 단추로 원래대로`, !!c.chat && c.doc.w === a.doc.w, c)
    await pg.click(BIG); await wait(250); await pg.click('[data-chatstrip] .ib'); await wait(250); ok(`${w} · 띠의 단추로 대화 펼치기`, !!(await look(pg)).chat)
    await pg.click(BIG); await wait(250); await pg.keyboard.press('Meta+Shift+d'); await wait(300); ok(`${w} · 문서를 닫으면 대화가 돌아온다`, !!(await look(pg)).chat)
    await pg.close()
  }
  { // 글 폭 고르기 — 이 기기에 남는다
    const pg = await open({ viewport: { width: 1728, height: 900 } }); await pg.click('.docwrap .dtb .ib[title="더 보기"]'); await pg.click('.menu .docw [data-v=slim]'); await wait(200)
    const s = await look(pg); ok('«좁게» 는 한 줄 58자', s.text < s.room - 80, s); await pg.screenshot({ path: 'test/tmp/docwide-menu.png' }).catch(() => {})
    await pg.reload(); await pg.waitForSelector('.docwrap .cm-content'); await wait(500); const r = await look(pg); ok('새로 열어도 고른 폭', r.text === s.text, r)
    await pg.click('.docwrap .dtb .ib[title="더 보기"]'); await pg.click('.menu .docw [data-v=fit]'); await wait(200); const f = await look(pg); ok('«맞춤» 으로 되돌아온다', Math.abs(f.text - f.room) <= 2, f); await pg.close()
  }
  { // 중간 폭 — 문서가 서랍이다
    const pg = await open({ viewport: { width: 1000, height: 800 } }); if (!(await pg.$('.drawer.right.open .docwrap'))) { await pg.click('.dock .db[title="파일"]'); await wait(400); await pg.evaluate(() => [...document.querySelectorAll('.drawer .trow')].find((e) => /readme\.md/.test(e.textContent))?.click()); await wait(700) }
    const a = await look(pg); await pg.screenshot({ path: 'test/tmp/docwide-mid0.png' }).catch(() => {}); await pg.click(BIG); await wait(400); const b = await look(pg); ok('중간 폭 · 서랍이 왼쪽 띠만 남기고 창을 채운다', b.alive && b.doc.x === 52 && b.doc.w === 948 && a.doc.w < 700, { a, b })
    await pg.screenshot({ path: 'test/tmp/docwide-mid.png' }).catch(() => {}); await pg.keyboard.press('Escape'); await wait(350); const c = await look(pg); ok('중간 폭 · ⎋ 한 번은 서랍 폭만 되돌린다', c.doc?.w === a.doc.w, c); await pg.close()
  }
  { const pg = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await pg.evaluate((id) => { localStorage.setItem('fb:x', id) }, bot.id)
    ok('폰에는 넓게 단추가 안 보인다', await pg.evaluate(() => [...document.querySelectorAll('.docwrap .acts')].every((e) => !e.offsetWidth))); await pg.close() }
  ok('콘솔 오류 없음', !errs.length, errs)
} catch (e) { ok('검사가 끝까지 돈다', false, e.message.slice(0, 300)) } finally { await br.close(); host.kill() }
process.exit(bad ? 1 : 0)
