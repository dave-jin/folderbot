// UN · 문서 속 할 일 (2026-12-26 Dave «모든 문서 안에서 바로 todo» · docs/PRD.md §4.9) — 문서에서 친 체크박스가 할 일이 되고, 할 일 칸 · 할 일 화면 · 오늘에 서고, 어디서 고쳐도 그 줄이 바뀐다. 맥과 폰. 실패면 exit 1.
import { phoneTab } from './fixtures/phone.mjs'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const t = (n) => mkdtempSync(join(tmpdir(), n))
const root = t('fb-dv-'), R = '2. Area/제품_시험', p2 = (n) => String(n).padStart(2, '0'), N = new Date(), today = `${N.getFullYear()}-${p2(N.getMonth() + 1)}-${p2(N.getDate())}`
for (const d of ['0. Inbox', '1. Projects', `${R}/02_작업`, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, R, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, R, 'readme.md'), '# 시험\n'); writeFileSync(join(root, R, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 원래 있던 일\n\n## 완료\n')
const DOC = '02_작업/강의안.md'
writeFileSync(join(root, R, DOC), '# 강의안\n\n## 준비물\n- [ ] 노트북\n- [x] 어댑터\n\n## 할 일\n\n끝 문단\n')
const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_HOME: t('fb-ch-'), FOLDERBOT_DATA: t('fb-cd-'), FOLDERBOT_NO_AUTH: '1', FOLDERBOT_NO_MAC_NOTIFY: '1', CLAUDE_CONFIG_DIR: t('fb-cc-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs') }
const PORT = 7484, base = `http://127.0.0.1:${PORT}`
execFileSync('node', ['bin/folderbot.mjs', 'init', root], { env, stdio: 'ignore' })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env, stdio: 'ignore' })
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() } }
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(150) } }
const bot = (await api('/bots/start', { rel: R })).j
const PW = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const br = await chromium.launch({ executablePath: PW, args: ['--no-sandbox'] })
let bad = 0; const ok = (n, v, d = '') => { if (!v) bad++; console.log(`${v ? '✅' : '🔴'} ${n}${v ? '' : ` — ${typeof d === 'string' ? d : JSON.stringify(d)}`}`) }
const errs = []
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const open = async (o) => {
  const pg = await br.newPage(o); pg.setDefaultTimeout(8000); pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.waitForSelector(o.isMobile ? '.app.phone' : '.composer .cin'); await wait(500); return pg
}
const file = (p = DOC) => readFileSync(join(root, R, p), 'utf8'), lineOf = (s, p) => file(p).split('\n').find((l) => l.includes(s)) ?? ''
const endOf = (pg, s) => pg.evaluate((s) => { const v = window.__fbEditor, d = v.state.doc; for (let n = 1; n <= d.lines; n++) if (d.line(n).text.includes(s)) { v.dispatch({ selection: { anchor: d.line(n).to } }); v.focus(); return d.line(n).text } return null }, s)
const shown = (pg, s) => pg.evaluate((s) => { const e = [...document.querySelectorAll('.cm-line')].find((x) => x.textContent.includes(s)); return e ? { text: e.innerText.replace(/\n/g, ' '), cls: e.className, chip: e.querySelector('.lp-when')?.textContent ?? null, raise: !!e.querySelector('.lp-raise') } : null }, s)
const ID = /<!-- t:[a-z0-9]{8} -->/
try {
  const pg = await open({ viewport: { width: 1600, height: 950 } }); const sh = async (n) => { if (process.env.SHOT) { await wait(200); await pg.screenshot({ path: `${process.env.SHOT}/${n}.png` }) } }
  await pg.click('.trow.dir[data-rel="02_작업"]'); await wait(400); await pg.click(`.trow[data-rel="${DOC}"]`); await pg.waitForSelector('.docwrap .cm-content'); await wait(500)
  ok('이미 있던 체크 칸은 할 일이 아니다', !(await pg.$('[data-doctodos]')) && (await shown(pg, '노트북'))?.raise === true, await shown(pg, '노트북'))
  // ── 치면 할 일 ──
  await endOf(pg, '## 할 일'); await pg.keyboard.press('Enter'); await pg.keyboard.type('[] 예제 캡처'); await until(() => ID.test(lineOf('예제 캡처')))
  ok('[] 와 빈칸으로 만들면 번호가 붙는다', /^- \[ \] 예제 캡처 <!-- t:\w{8} -->$/.test(lineOf('예제 캡처')), file()); let s1 = await shown(pg, '예제 캡처')
  ok('번호는 안 보이고 색 테두리', s1 && !/t:/.test(s1.text) && s1.cls.includes('lp-todo'), s1)
  await pg.keyboard.type(' 두 장'); await pg.keyboard.press('Enter'); await pg.keyboard.type('대관 확인'); await until(() => ID.test(lineOf('대관 확인'))); await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); await pg.keyboard.type('그냥 글'); await wait(1100)
  ok('이어 치면 앞 번호는 그대로 · 빈 줄 ⏎ 로 끝낸다', /^- \[ \] 예제 캡처 두 장 <!-- t:\w{8} -->$/.test(lineOf('예제 캡처')) && ID.test(lineOf('대관 확인')) && lineOf('그냥 글') === '그냥 글' && (file().match(/t:\w{8}/g) ?? []).length === 2, file())
  ok('손대지 않은 체크 칸은 그대로', lineOf('노트북') === '- [ ] 노트북' && lineOf('어댑터') === '- [x] 어댑터', file())
  // 한글 조합 중에는 번호를 붙이지 않는다
  await endOf(pg, '대관 확인'); await pg.keyboard.press('Enter'); const cdp = await pg.context().newCDPSession(pg); for (const c of ['ㅎ', '하', '한', '한ㄱ', '한그', '한글']) { await cdp.send('Input.imeSetComposition', { text: c, selectionStart: c.length, selectionEnd: c.length }); await wait(250) }
  await cdp.send('Input.insertText', { text: '한글 다듬기' }); await until(() => ID.test(lineOf('한글 다듬기'))); ok('한글을 조합해도 온전하다', /^- \[ \] 한글 다듬기 <!-- t:\w{8} -->$/.test(lineOf('한글 다듬기')) && !/한한|ㅎ/.test(file()), file())
  await endOf(pg, '그냥 글'); await pg.keyboard.press('Enter'); await pg.keyboard.type('/할일'); await wait(400); await pg.keyboard.press('Enter'); await wait(150); await pg.keyboard.type('메뉴로 만든 일'); await until(() => ID.test(lineOf('메뉴로 만든 일'))); ok('/할일 로 만든 줄도 할 일', /^- \[ \] 메뉴로 만든 일 <!-- t:\w{8} -->$/.test(lineOf('메뉴로 만든 일')), file())
  await pg.evaluate(() => { const v = window.__fbEditor, d = v.state.doc; for (let n = 1; n <= d.lines; n++) if (d.line(n).text.includes('메뉴로 만든 일')) { v.dispatch({ changes: { from: d.line(n).from - 1, to: d.line(n).to }, userEvent: 'delete' }); break } }); await until(() => !lineOf('메뉴로 만든 일')); ok('줄을 지우면 할 일도 없다', !!(await until(async () => (await pg.$$eval('.dtodo .tt', (x) => x.map((e) => e.textContent))).every((x) => x !== '메뉴로 만든 일'))))
  // 커서 · 지우기
  await endOf(pg, '예제 캡처 두 장'); await pg.keyboard.press('Backspace'); await wait(1000); ok('줄 끝에서 지우면 글자가 지워진다', /^- \[ \] 예제 캡처 두 {1,2}<!-- t:\w{8} -->$/.test(lineOf('예제 캡처')), lineOf('예제 캡처')); await pg.keyboard.type('장'); await wait(900)
  // ── 할 일 칸 ── OT · 프로젝트의 «할 일» 탭에 있다
  await pg.locator('.pj-v button', { hasText: '할 일' }).click()
  const list = await until(async () => { const l = await pg.$$eval('[data-doctodos] .dtodo .tt', (x) => x.map((e) => e.textContent)); return l.length === 3 ? l : null }); ok('할 일 칸 — 문서에 적은 일', !!list && list.includes('대관 확인'), await pg.$$eval('[data-doctodos]', (x) => x.map((e) => e.textContent)))
  ok('문서 이름이 붙는다', await pg.evaluate(() => [...document.querySelectorAll('.dtodo .dfrom')].every((e) => e.textContent === '강의안')))
  await sh('문서-할-일')
  // ── 칩 → 날짜와 시각 ──
  await pg.locator('.cm-line', { hasText: '대관 확인' }).hover(); await pg.locator('.cm-line', { hasText: '대관 확인' }).locator('.lp-when').click(); await pg.waitForSelector('.whenm'); await sh('날짜-메뉴')
  const mb = await pg.locator('.whenm').boundingBox(); ok('메뉴가 화면 안', mb && mb.x >= 0 && mb.x + mb.width <= 1600 && mb.y + mb.height <= 950, mb)
  await pg.locator('.whenm button', { hasText: '오늘' }).first().click(); await until(() => lineOf('대관 확인').includes(`⏳ ${today}`)); ok('오늘 — 그 줄에 적힌다', new RegExp(`^- \\[ \\] 대관 확인 ⏳ ${today} <!-- t:\\w{8} -->$`).test(lineOf('대관 확인')), lineOf('대관 확인'))
  s1 = await shown(pg, '대관 확인'); ok('칩이 «오늘»', s1?.chip === '오늘', s1)
  await pg.locator('.cm-line', { hasText: '대관 확인' }).locator('.lp-when').click(); await pg.fill('.whenm input[type="time"]', '10:30'); await until(() => /at:10:30/.test(lineOf('대관 확인'))); await pg.keyboard.press('Escape'); await wait(300); s1 = await shown(pg, '대관 확인'); ok('시각을 정하면 칩이 시각', s1?.chip === '10:30' && /at:10:30/.test(lineOf('대관 확인')), { s1, l: lineOf('대관 확인') })
  const day = await until(async () => { const r = (await api('/today')).j; return JSON.stringify(r).includes('대관 확인') ? r : null }); ok('오늘에 선다', !!day)
  await pg.locator('.cm-line', { hasText: '노트북' }).hover(); await pg.locator('.cm-line', { hasText: '노트북' }).locator('.lp-raise').click(); await until(() => ID.test(lineOf('노트북'))); ok('체크 칸을 할 일로 올린다', ID.test(lineOf('노트북')), lineOf('노트북'))
  await pg.locator('.cm-line', { hasText: '노트북' }).hover(); await pg.locator('.cm-line', { hasText: '노트북' }).locator('.lp-when').click(); await pg.locator('.whenm button', { hasText: '할 일에서 빼기' }).click(); await until(() => lineOf('노트북') === '- [ ] 노트북'); ok('할 일에서 빼면 체크 칸만 남는다', lineOf('노트북') === '- [ ] 노트북', lineOf('노트북'))
  // ── 할 일 칸에서 끝내기 → 문서 ──
  await pg.locator('.dtodo', { hasText: '한글 다듬기' }).locator('.bx').click(); await until(() => /^- \[x\] 한글 다듬기/.test(lineOf('한글 다듬기'))); ok('할 일 칸에서 끝내면 문서도 끝', new RegExp(`^- \\[x\\] 한글 다듬기 ✅ ${today} <!-- t:\\w{8} -->$`).test(lineOf('한글 다듬기')), lineOf('한글 다듬기'))
  ok('열린 문서에도 바로 보인다', !!(await until(async () => (await shown(pg, '한글 다듬기'))?.cls.includes('done')))); ok('끝난 일은 접힌다', await pg.evaluate(() => /끝난 일 1개/.test(document.querySelector('[data-doctodos]').textContent)))
  await pg.locator('.cm-line', { hasText: '예제 캡처' }).locator('.lp-check').click(); await until(() => /^- \[x\] 예제/.test(lineOf('예제 캡처'))); ok('문서에서 체크하면 끝낸 날까지', lineOf('예제 캡처').includes(`✅ ${today}`), lineOf('예제 캡처')); await pg.locator('.cm-line', { hasText: '예제 캡처' }).locator('.lp-check').click(); await until(() => /^- \[ \] 예제/.test(lineOf('예제 캡처'))); ok('다시 풀면 날도 빠진다', /^- \[ \] 예제 캡처 두 장 <!-- t:\w{8} -->$/.test(lineOf('예제 캡처')), lineOf('예제 캡처'))
  // ── 복사하면 번호가 안 나간다 ──
  const cp = await pg.evaluate(() => { const v = window.__fbEditor, d = v.state.doc; for (let n = 1; n <= d.lines; n++) if (d.line(n).text.includes('대관 확인')) { v.dispatch({ selection: { anchor: d.line(n).from, head: d.line(n).to } }); break } v.focus(); const dt = new DataTransfer(); v.contentDOM.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain') }); ok('복사한 글에는 번호가 없다', cp.startsWith('- [ ] 대관 확인') && !/<!--/.test(cp), cp)
  // ── 플래너 ── 그 줄로
  await pg.click('[data-nav="all"]'); await pg.waitForSelector('.pl-row')
  await wait(500); const tp = (await pg.$$eval('.pl-row', (l) => l.map((e) => e.innerText))).join('\n'); ok('플래너에도 선다', /대관 확인/.test(tp) && /강의안/.test(tp), tp.slice(0, 500)); await sh('할-일-화면')
  await pg.locator('.pl-row', { hasText: '대관 확인' }).first().locator('.b').click({ position: { x: 16, y: 8 } }); await pg.waitForSelector('.tkd'); await wait(400); await sh('할-일-자세히'); ok('상세 창에 적은 문서', /강의안/.test(await pg.locator('.tkd [data-godoc]').innerText()))
  // 밖(봇 · 다른 편집기)에서 고쳐도 목록이 따라온다
  await pg.goto(`${base}/#bot=${bot.id}`); await pg.reload(); await pg.waitForSelector('.composer .cin'); await pg.waitForSelector('.dtodo'); writeFileSync(join(root, R, DOC), file().replace('대관 확인', '대관 다시 확인')); ok('밖에서 고치면 따라온다', !!(await until(() => pg.evaluate(() => [...document.querySelectorAll('.dtodo .tt')].some((e) => e.textContent === '대관 다시 확인')), 50)))
  await wait(1200); await pg.locator('.dtodo .tdb', { hasText: '대관 다시 확인' }).click(); await pg.waitForSelector('.docwrap .cm-content'); await wait(900); ok('누르면 문서의 그 줄로', await pg.evaluate(() => document.querySelector('.lp-hit')?.closest('.cm-line')?.textContent.includes('대관 다시 확인')), await pg.evaluate(() => ({ hit: document.querySelectorAll('.lp-hit').length, doc: window.__fbEditor?.state.doc.toString() })))
  // todo.md 편집기
  await pg.locator('.pj-v button', { hasText: '파일' }).click(); await pg.click('.trow[data-rel="todo.md"]'); await wait(900); s1 = await shown(pg, '원래 있던 일'); if (s1) ok('todo.md 줄에도 칩 · 번호는 안 단다', s1.chip !== null && !s1.raise && lineOf('원래', 'todo.md') === '- [ ] 원래 있던 일', s1)
  await pg.close()
  // ── 폰 ──
  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const ps = async (n) => { if (process.env.SHOT) { await wait(250); await ph.screenshot({ path: `${process.env.SHOT}/폰-${n}.png` }) } }
  await phoneTab(ph, bot.id, 'files'); await ph.evaluate((d) => { if (!document.querySelector(`.trow[data-rel="${d}"]`)) [...document.querySelectorAll('.trow.dir')].find((e) => e.dataset.rel === '02_작업')?.click() }, DOC); await wait(400); await ph.locator(`.trow[data-rel="${DOC}"]`).tap(); await ph.waitForSelector('.cm-content'); await wait(700)
  const w = await ph.evaluate(() => [...document.querySelectorAll('.lp-when,.lp-raise')].filter((e) => e.offsetWidth).map((e) => { const b = e.getBoundingClientRect(); return { h: b.height, w: b.width, r: b.right, o: getComputedStyle(e).opacity } })); ok('폰 — 칩이 늘 보이고 화면 안', w.length >= 3 && w.every((b) => b.r <= 390 && b.o === '1' && b.h >= 32 && b.w >= 32), w); await ps('문서')
  await ph.locator('.cm-line', { hasText: '대관 다시' }).locator('.lp-when').tap(); await ph.waitForSelector('.whenm'); await wait(300); const pm = await ph.evaluate(() => ({ b: document.querySelector('.whenm').getBoundingClientRect().toJSON(), h: [...document.querySelectorAll('.whenm button, .whenm .dpick')].map((e) => e.getBoundingClientRect().height) })); ok('폰 메뉴 — 줄 44 · 화면 안', pm.h.every((h) => h >= 44) && pm.b.left >= 0 && pm.b.right <= 390 && pm.b.bottom <= 844, pm); await ps('날짜-메뉴')
  await ph.locator('.whenm button', { hasText: '내일' }).first().tap(); await until(() => !lineOf('대관 다시').includes(`⏳ ${today}`)); ok('폰에서 내일로', /⏳ \d{4}-\d\d-\d\d/.test(lineOf('대관 다시')) && !lineOf('대관 다시').includes(today), lineOf('대관 다시'))
  ok('화면 오류 0', !errs.length, errs)
} catch (e) { bad++; if (process.env.SHOT) for (const p of br.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${process.env.SHOT}/멈춘-곳.png` }); console.error('ERR', e); console.log(file()) } finally { await br.close(); host.kill() }
console.log(bad ? `\n🔴 ${bad}개` : '\n✅ 문서 속 할 일 모두 통과'); process.exit(bad ? 1 : 0)
