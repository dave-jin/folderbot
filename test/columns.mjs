// UN · 칸 순서 (2026-12-26 Dave «폴더 > 할일 > 문서 > 대화» · docs/PRD.md §4.9) — 실제 화면에서 자리 · 폭 · 끌기 · 설정 · 폰 탭을 잰다. 실패면 exit 1.
import { phoneTab } from './fixtures/phone.mjs'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const t = (n) => mkdtempSync(join(tmpdir(), n))
const root = t('fb-cv-'), R = '2. Area/제품_시험'
for (const d of ['0. Inbox', '1. Projects', R, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, R, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, R, 'readme.md'), '# 시험\n\n본문\n'); writeFileSync(join(root, R, 'todo.md'), '# todo\n\n- [ ] 하나\n')
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: t('fb-ch-'), FOLDERBOT_DATA: t('fb-cd-'), FOLDERBOT_NO_AUTH: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', CLAUDE_CONFIG_DIR: t('fb-cc-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs') }
const PORT = 7481, base = `http://127.0.0.1:${PORT}`
execFileSync('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' })
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(150) } }
const bot = (await api('/bots/start', { rel: R })).j
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] })
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const errs = []
const open = async (o, seed = {}) => {
  const pg = await br.newPage(o); pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript((sd) => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark'); for (const [k, v] of Object.entries(sd)) if (!localStorage.getItem(k)) localStorage.setItem(k, v) }, seed)
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.waitForSelector(o.isMobile ? '.app.phone' : '.composer .cin'); await wait(500); return pg
}
// 왼쪽부터 보이는 칸과 폭
const cols = (pg) => pg.evaluate(() => {
  const SEL = { f: '.cols > .col.side.left, .cols > .strip.left', t: '.cols > .rpwrap, .cols > .strip.right', d: '.cols > .docwrap', c: '.cols > .col:not(.side)' }
  const l = Object.entries(SEL).map(([k, q]) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { k, x: Math.round(r.left), w: Math.round(r.width) } }).filter(Boolean).sort((a, b) => a.x - b.x)
  return { ord: l.map((x) => x.k).join(''), w: Object.fromEntries(l.map((x) => [x.k, x.w])), x: Object.fromEntries(l.map((x) => [x.k, x.x])), end: Math.max(...l.map((x) => x.x + x.w)), vw: innerWidth }
})
try {
  const pg = await open({ viewport: { width: 1500, height: 900 } })
  await pg.waitForSelector('.docwrap'); await pg.keyboard.press('Meta+Shift+d'); await wait(400)   // UN · 처음 고른 폴더는 안내문이 저절로 선다 — 닫고 잰다
  let c = await cols(pg); ok('문서를 안 열면 폴더 · 할 일 · 대화', c.ord === 'ftc' && c.end === c.vw, c)
  await pg.evaluate(() => [...document.querySelectorAll('.trow')].find((e) => /readme\.md/.test(e.textContent))?.click()); await pg.waitForSelector('.docwrap'); await wait(500)
  c = await cols(pg); ok('문서를 열면 폴더 · 할 일 · 문서 · 대화', c.ord === 'ftdc' && c.end === c.vw, c); ok('대화는 정한 폭, 문서가 나머지', c.w.c === 396 && c.w.d > 480, c.w)
  // 치던 글과 칸이 살아 있나 — 칸을 옮겨도 다시 만들어지지 않는다
  await pg.click('.composer .cin'); await pg.keyboard.type('치던 글'); await pg.evaluate(() => { document.querySelector('.col.chat').__same = 1; document.querySelector('.docwrap').__same = 1 })
  const grip = async (k) => { const b = await pg.locator(`.cgrip[data-k=${k}] > button`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  for (const k of ['f', 't', 'd', 'c']) { const g = await grip(k); ok(`손잡이가 칸 가운데(${k})`, Math.abs(g.x - (c.x[k] + c.w[k] / 2)) <= 2, { g, x: c.x[k], w: c.w[k] }) }
  let g = await grip('t'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); await pg.mouse.move(g.x + 500, g.y + 30, { steps: 12 }); await wait(280)
  c = await cols(pg); ok('끄는 동안 다른 칸이 비켜난다', c.x.d < c.x.t, c)
  await pg.keyboard.press('Escape'); await wait(300); await pg.mouse.up(); c = await cols(pg); ok('⎋ 는 제자리', c.ord === 'ftdc' && (await api('/state')).j.cols === 'ftdc', c)
  g = await grip('t'); await pg.mouse.move(g.x, g.y); await pg.mouse.down(); await pg.mouse.move(g.x + 500, g.y, { steps: 12 }); await pg.mouse.up(); await wait(400)
  c = await cols(pg); ok('놓으면 그 순서', c.ord === 'fdtc' && c.end === c.vw, c); ok('메인에 남는다', (await api('/state')).j.cols === 'fdtc')
  ok('칸이 다시 만들어지지 않는다 · 치던 글이 산다', await pg.evaluate(() => !!document.querySelector('.col.chat').__same && !!document.querySelector('.docwrap').__same && /치던 글/.test(document.querySelector('.composer .cin').textContent)))
  await pg.locator('.cgrip[data-k=t] > button').focus(); await pg.keyboard.press('ArrowLeft'); await wait(300); c = await cols(pg); ok('← 키로 한 칸', c.ord === 'ftdc', c)
  // 다른 기기에서 바꾸면 바로 따른다
  await api('/cols', { cols: 'cdtf' }); await wait(500); c = await cols(pg); ok('다른 기기에서 바꾼 순서를 바로 따른다', c.ord === 'cdtf' && c.end === c.vw, c)
  ok('틀린 순서는 거절', (await api('/cols', { cols: 'fftc' })).s === 400 && (await api('/state')).j.cols === 'cdtf')
  // 선 — 어느 순서에서든 늘어나는 칸에서 먼 쪽 칸이 커서를 따라온다
  for (const o of ['ftdc', 'cdtf', 'dctf']) {
    await api('/cols', { cols: o }); await wait(400)
    for (const d of await pg.evaluate(() => [...document.querySelectorAll('.divx')].map((e) => e.dataset.div))) {
      const at = o.indexOf('d'), k = o.indexOf(d[0]) < at ? d[0] : d[1], dir = k === d[0] ? 1 : -1
      const b = await pg.locator(`.divx[data-div=${d}]`).boundingBox(); const w0 = (await cols(pg)).w[k]
      await pg.mouse.move(b.x, 500); await pg.mouse.down(); await pg.mouse.move(b.x + 40 * dir, 500, { steps: 6 }); await pg.mouse.up(); await wait(80); const c1 = await cols(pg)
      ok(`${o} · 선 ${d} 를 끌면 ${k} 폭이 40`, Math.abs(c1.w[k] - w0 - 40) <= 2 && c1.end === c1.vw, { w0, w1: c1.w[k] })
      await pg.locator(`.divx[data-div=${d}]`).dblclick(); await wait(60)
    }
  }
  // 접기 · 좁은 창
  await api('/cols', { cols: 'ftdc' }); await wait(300)
  await pg.click('.rpwrap .hdr .acts .ib.on'); await wait(250); c = await cols(pg); ok('할 일을 접으면 띠 44', c.w.t === 44 && c.ord === 'ftdc' && c.end === c.vw, c)
  await pg.hover('.strip.right .ib >> nth=1'); await wait(100); const fly = await pg.evaluate(() => { const f = [...document.querySelectorAll('.strip.right .fly')].find((e) => e.getClientRects().length); const r = f?.getBoundingClientRect(); const s = document.querySelector('.strip.right').getBoundingClientRect(); return r && { in: r.right <= innerWidth && r.left >= s.left + 30 } }); ok('띠 이름표가 안쪽으로 뜬다', fly?.in, fly ?? 'fly 없음')
  await pg.click('.strip.right .ib >> nth=0'); await pg.setViewportSize({ width: 1200, height: 800 }); await wait(400); c = await cols(pg)
  ok('1200 에서 네 칸이 다 든다', c.ord === 'ftdc' && c.end === 1200 && c.w.d >= 380 && c.w.c >= 360, c)
  await pg.setViewportSize({ width: 1500, height: 900 }); await wait(300)
  // 맥 앱 창 단추 자리 — 맨 왼쪽 칸 머리줄이 비운다
  await pg.evaluate(() => document.querySelector('.app').classList.add('desktop'))
  for (const [o, q] of [['ftdc', '.col.side.left .hdr'], ['tfdc', '.rpwrap .hdr'], ['dftc', '.docwrap .hdr'], ['cftd', '.col.chat > .hdr']]) {
    await api('/cols', { cols: o }); await wait(350); await pg.evaluate(() => document.querySelector('.app').classList.add('desktop'))
    const p = await pg.evaluate((q) => ({ me: getComputedStyle(document.querySelector(q)).paddingLeft, n: [...document.querySelectorAll('.cols .hdr')].filter((h) => parseFloat(getComputedStyle(h).paddingLeft) >= 80).length }), q); ok(`창 단추 자리는 맨 왼쪽 칸만(${o})`, p.me === '84px' && p.n === 1, p)
  }
  await pg.reload(); await pg.waitForSelector('.composer .cin'); await wait(600)
  // 설정
  await pg.keyboard.press('Meta+Comma'); await pg.waitForSelector('[data-colorder]'); ok('설정에 지금 순서', await pg.getAttribute('[data-colorder]', 'data-colorder') === 'cftd')
  await pg.click('[data-colorder] .coc[data-k=c] .mv .ib >> nth=1'); await wait(300); ok('설정에서 한 칸 오른쪽', (await api('/state')).j.cols === 'fctd')
  await pg.click('[data-colreset]'); await wait(300); ok('처음 순서로', (await api('/state')).j.cols === 'ftdc' && !(await pg.$('[data-colreset]')))
  if (process.env.SHOT) { await pg.screenshot({ path: `${process.env.SHOT}/설정.png` }); await pg.keyboard.press('Escape'); await wait(300); await pg.screenshot({ path: `${process.env.SHOT}/맥.png` }) }
  await pg.close()
  // 폰 — 아래 탭 차례와 설정 단추 크기
  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const tabs = () => ph.evaluate(() => [...document.querySelectorAll('.tabbar [data-tab]')].map((e) => e.dataset.tab).join(' '))
  // OT · 아래 탭은 자리 셋이라 칸 순서를 따르지 않는다(칸은 맥에만 있다)
  await phoneTab(ph, bot.id, 'todo'); ok('폰 탭 차례', await tabs() === 'today all proj', await tabs())
  await api('/cols', { cols: 'ctdf' }); await wait(400); ok('칸 순서를 바꿔도 폰 탭은 그대로', await tabs() === 'today all proj', await tabs()); await api('/cols', { cols: 'ftdc' })
  if (process.env.SHOT) await ph.screenshot({ path: `${process.env.SHOT}/폰.png` })
  ok('화면 오류 0', !errs.length, errs)
} catch (e) { bad++; console.error('ERR', e) } finally { await br.close(); host.kill() }
console.log(bad ? `\n🔴 ${bad}개` : '\n✅ 칸 순서 모두 통과'); process.exit(bad ? 1 : 0)
