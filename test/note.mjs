// NT · 하루 노트 · 글 내용 찾기 · 폰 글 도구 (2026-12-21 Dave «이대로 만들기» · 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-21_노트-목업/노트.html`)
// ① 맥 1440: 플래너 «오늘» 의 맨 오른쪽 칸이 «오늘 노트» · 적으면 볼트가 정한 폴더(`.folderbot/notes.json`)에 그날 md 하나 · 빈 노트는 파일을 안 만든다
// ② 다른 데서 고친 줄과 합친다(내 글도 남의 글도 남는다) · 할 일을 열어도 노트는 그 자리 · 날짜 앞뒤 · 봇이 남긴 기록
// ③ ⌘K: 두 글자부터 글 내용 · 누르면 그 글의 그 줄이 보이고 맞은 말이 칠해진다(이미 열린 글이어도) · 보관함은 켜야 나온다 · 하루 노트는 «오늘» 에서 열린다
// ④ 폰 390: 노트 줄 → 화면 · 자판 위 글 도구(44px · 누르면 초점이 안 빠진다 · 제목/굵게/목록/체크/사진) · 적기 칸의 [할 일 | 노트] · 찾기 화면
// ⑤ 폰이 끊긴 채 적은 노트: 새로 켜도 남아 있고, 이어지면 그사이 맥에서 적은 줄과 합쳐져 한 번만 간다
// 고치기 전 판(main f3979cf)에는 /api/note · /api/find 와 화면이 없어 모두 빨갛다. `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)); const root = tmp('fb-vault-')
const L = '2. Projects/강의_노션입문', DIR = '3. Area/개인_비서실/데일리'
for (const d of ['1. Inbox', L, '3. Area/개인_비서실', '4. Resources', '5. Archive/옛-강의', '.folderbot/ops']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'); const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const T = new Date(), today = ymd(T), yest = ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() - 1))
writeFileSync(join(root, '.folderbot/notes.json'), JSON.stringify({ dir: DIR }))
writeFileSync(join(root, L, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, L, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 강의안 보내기 📅 ${today}\n`)
writeFileSync(join(root, L, '수강생-안내문.md'), `# 안내문\n\n${Array.from({ length: 90 }, (_, i) => `안내 ${i + 1}번째 문단이에요.`).join('\n\n')}\n\n시작 이틀 전까지는 전액 환불한다.\n\n${Array.from({ length: 40 }, (_, i) => `뒤 ${i + 1}번째 문단이에요.`).join('\n\n')}\n`)
writeFileSync(join(root, L, '계약.md'), '# 계약\n\n중도 해지 때는 진행한 회차를 빼고 환불한다.\n')
writeFileSync(join(root, '5. Archive/옛-강의/공지.md'), '환불은 신청한 곳에서 한다.\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.NT_PORT || 7521), SHOTS = process.env.NT_SHOTS, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const lec = await api('/bots/start', { rel: L }); await api(`/bots/${lec.id}/sessions`, { name: '보는 대화' })
writeFileSync(join(root, `.folderbot/ops/runs-${today.slice(0, 7)}.jsonl`), ['아침 뉴스', '영수증', '메일 훑기', '주간 표'].flatMap((n, i) => [{ ts: `${today}T00:0${i}:00`, event: 'start', botId: lec.id, bot: '강의', routine: n, run: `r${i}` }, { ts: `${today}T00:0${i}:30`, event: 'end', botId: lec.id, bot: '강의', routine: n, run: `r${i}`, ok: i !== 1, result: i === 1 ? 'fail' : 'ok' }]).map((x) => JSON.stringify(x)).join('\n') + '\n')
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 25) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const file = (d) => join(root, DIR, `${d}.md`); const md = (d = today) => { try { return readFileSync(file(d), 'utf8') } catch { return '' } }
const out = {}; let ok = true
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const step = async (k, f) => { try { await f() } catch (e) { if (SHOTS) await (k.startsWith('폰') ? ph : mac).screenshot({ path: join(SHOTS, `실패_${k}.png`) }).catch(() => {}); check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 3).join(' ') }) } }
const shot = async (pg, n) => { if (SHOTS) { await wait(300); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t); localStorage.setItem('fb:onboarded', '1') }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => check('화면 오류', { ok: false, err: String(e.message) })); await pg.goto(base + '/'); return pg }
const txt = (pg, sel) => pg.$$eval(sel, (l) => l.map((x) => x.textContent))
const doc = (pg) => pg.evaluate(() => window.__fbEditor.state.doc.toString())
const end = (pg) => pg.evaluate(() => { const v = window.__fbEditor; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus() })
/** 칠한 말이 화면 안에 보이나 */
const hit = (pg) => pg.evaluate(() => { const e = document.querySelector('.lp-hit'); if (!e) return null; const r = e.getBoundingClientRect(); return { t: e.textContent, line: e.closest('.cm-line').textContent, in: r.top > 60 && r.bottom < innerHeight - 40, mid: Math.round(r.top) } })
const mac = await open({ width: 1440, height: 900 }, false)

await step('맥 첫 모양', async () => {
  await mac.waitForSelector('.pl-note .ntpane .cm-content', { timeout: 15000 }); await wait(400)
  const v = await mac.evaluate(() => ({ tabs: document.querySelector('.pl-note .pl-t h2')?.textContent, h: document.querySelector('.nt-h b').textContent, ph: document.querySelector('.nt-ph')?.textContent, rec: [...document.querySelectorAll('.nt-rec .ln')].map((x) => x.textContent), more: document.querySelector('.nt-rec .td-more')?.textContent, next: document.querySelectorAll('.nt-h .ib')[1].disabled, tools: !!document.querySelector('.mdtools') })); 
  check('맥 첫 모양', { ...v, ok: v.tabs === '오늘 노트' && /^오늘 · /.test(v.h) && !!v.ph && v.rec.length === 3 && v.rec.some((x) => /영수증.*못 끝냈어요/.test(x)) && v.more === '더 보기 1' && v.next && !v.tools && !existsSync(file(today)) })
})
await step('적기', async () => {
  await mac.click('.ntpane .cm-content'); await mac.keyboard.type('- 떠오른 것 하나'); await mac.keyboard.press('Enter'); await mac.keyboard.type('둘째'); await mac.keyboard.press('Enter'); await mac.keyboard.press('Enter'); await mac.keyboard.type('## 오후 통화')
  const saved = await until(() => md() === '- 떠오른 것 하나\n- 둘째\n## 오후 통화'); const st = await until(async () => (await txt(mac, '.pl-note .nt-st')).join() === '저장됨'); await shot(mac, '01_맥-오늘-노트')
  check('적기', { saved, md: md(), st, ok: !!saved && !!st })
})
await step('다른 데서 고친 줄과 합치기', async () => {
  // 화면이 새 글을 받기 전에 겹치게 — 적자마자 파일의 다른 줄을 고친다
  await end(mac); await mac.keyboard.type(' 끝'); writeFileSync(file(today), md().replace('- 떠오른 것 하나', '- 떠오른 것 하나(봇이 고침)'))
  const both = await until(() => /봇이 고침/.test(md()) && /오후 통화 끝/.test(md())); const h2 = await mac.evaluate(() => [...document.querySelectorAll('.ntpane .cm-line')].map((x) => `${x.className} ${getComputedStyle(x.lastElementChild ?? x).fontSize}`)); const seen = await until(async () => /봇이 고침/.test(await doc(mac)) && /오후 통화 끝/.test(await doc(mac)))
  const files = readdirSync(join(root, DIR)); check('다른 데서 고친 줄과 합치기', { both, seen, files, h2, ok: !!both && !!seen && files.length === 1 })
})
await step('할 일을 열어도 노트는 그 자리', async () => {
  // OT · 일을 열면 오른쪽 두 칸이 문서와 대화가 된다. 노트는 목록의 줄로 물러났다가 누르면 그 자리로 돌아온다
  await mac.locator('.pl-today .pl-row .b').first().click(); const pick = await until(async () => (await mac.inputValue('.tkd .nm')) === '강의안 보내기'); const row0 = await until(async () => !!(await mac.$('.pl-today .nt-row')) && !(await mac.$('.pl-note')))
  await mac.click('.pl-today .nt-row'); const shut = await until(async () => !(await mac.$('.tkd')) && !!(await mac.$('.pl-note .ntpane .cm-content')))
  await mac.click('.pl-note [aria-label="오늘 노트 접기"]'); const row = await until(async () => !!(await mac.$('.pl-today .nt-row')) && !(await mac.$('.pl-note'))); await mac.click('.pl-today .nt-row'); const again = await until(async () => !!(await mac.$('.pl-note .ntpane .cm-content')))
  check('할 일을 열어도 노트는 그 자리', { pick, row0, shut, row, again, ok: !!pick && !!row0 && !!shut && !!row && !!again })
})
await step('날짜 앞뒤', async () => {
  await mac.click('.nt-h .ib >> nth=0'); const h = await until(async () => { const t = (await txt(mac, '.nt-h b')).join(); return /^어제 · /.test(t) && t }); const empty = await until(async () => (await txt(mac, '.nt-ph')).join())
  await mac.waitForSelector('.ntpane .cm-content'); await mac.click('.ntpane .cm-content'); await mac.keyboard.type('어제 적은 것'); await mac.click('.nt-h .ib >> nth=1')   // 0.8초를 안 기다리고 떠나도 저장된다
  const y = await until(() => md(yest) === '어제 적은 것'); const t = await until(async () => /^오늘 · /.test((await txt(mac, '.nt-h b')).join()) && /오후 통화/.test(await doc(mac)))
  check('날짜 앞뒤', { h, empty, y, t, ok: !!h && !!empty && !!y && !!t && !/어제 적은/.test(md()) })
})
await step('글 내용 찾기', async () => {
  await mac.keyboard.press('Escape'); await mac.keyboard.press('Meta+Shift+k'); await mac.fill('.srch input:not([type=checkbox])', '환불')
  const names = await until(async () => { const l = await txt(mac, '.srch .fd-hit .n'); return l.length === 2 ? l : null }); const mark = await txt(mac, '.srch .fd-hit mark'); await shot(mac, '02_맥-글-내용-찾기')
  await mac.check('.srch .fd-arch input'); const arch = await until(async () => { const l = await txt(mac, '.srch .fd-hit .wh'); return l.some((x) => /보관함/.test(x)) ? l : null }); await mac.uncheck('.srch .fd-arch input')
  await until(async () => (await txt(mac, '.srch .fd-hit')).length === 2)
  await mac.click('.srch .fd-hit:has-text("수강생-안내문")'); const at = await until(async () => { const h = await hit(mac); return h?.in ? h : null }); await wait(500); const still = await hit(mac); await shot(mac, '03_맥-그-줄로')
  check('글 내용 찾기', { names, mark: mark.length, arch, at, still, focus: await mac.evaluate(() => window.__fbEditor.hasFocus), ok: names?.includes('수강생-안내문.md') && mark.length >= 2 && !!arch && at?.t === '환불' && !!still?.in })
})
await step('이미 열린 글에서 다시', async () => {
  await mac.evaluate(() => { document.querySelector('.docwrap .cm-scroller').scrollTop = 0 }); await wait(300)
  await mac.keyboard.press('Meta+Shift+k'); await mac.fill('.srch input:not([type=checkbox])', '뒤 3번째'); await until(async () => (await txt(mac, '.srch .fd-hit')).length === 1); await mac.waitForTimeout(100)
  for (let i = 0; i < 6 && !(await mac.$('.srch .fd-hit.on')); i++) await mac.keyboard.press('ArrowDown'); await mac.keyboard.press('Enter')
  const at = await until(async () => { const h = await hit(mac); return h?.in && /뒤 3번째/.test(h.line) ? h : null }); check('이미 열린 글에서 다시', { at, ok: !!at })
})
await step('하루 노트 찾기', async () => {
  await mac.keyboard.press('Meta+Shift+k'); await mac.fill('.srch input:not([type=checkbox])', '어제 적은'); const n = await until(async () => { const l = await txt(mac, '.srch .fd-hit .n'); return l.length ? l : null }); await mac.click('.srch .fd-hit')
  const on = await until(async () => /^어제 · /.test((await txt(mac, '.pl-note .nt-h b')).join()) && (await hit(mac))); check('하루 노트 찾기', { n, on, ok: /^노트 · /.test(n?.[0] ?? '') && !!on })
})
await step('좁은 창과 밝은 화면', async () => {
  await mac.click('.nt-h .ib >> nth=1'); await mac.setViewportSize({ width: 900, height: 800 }); await wait(500); if (await mac.$('.nts')) await mac.click('.nts .td-h .ib'); await shot(mac, '03b_좁은-창-목록'); await mac.waitForSelector('.nt-row'); const row = (await txt(mac, '.nt-row')).join(); await mac.click('.nt-row'); await mac.waitForSelector('.nts .ntpane .cm-content')
  const over = await mac.evaluate(() => document.documentElement.scrollWidth > innerWidth); await shot(mac, '04_좁은-창-노트'); await mac.click('.nts .td-h .ib'); const back = await until(async () => !!(await mac.$('.pl-today'))); await mac.setViewportSize({ width: 1440, height: 900 })
  if (SHOTS) { const lt = await open({ width: 1440, height: 900 }, false, 'light'); await lt.waitForSelector('.ntpane .cm-content'); await wait(500); await shot(lt, '05_맥-밝은-화면'); await lt.close() }
  check('좁은 창과 밝은 화면', { row, over, back, ok: /오늘 노트/.test(row) && /떠오른 것 하나/.test(row) && !over && !!back })
})

// ── 폰 ──
const ph = await open({ width: 390, height: 844 }, true)
const small = (pg, sel) => pg.$$eval(sel, (l) => l.filter((b) => b.offsetParent || getComputedStyle(b.closest('.mdtools') ?? b).position === 'fixed').filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => `${b.className}:${Math.round(b.getBoundingClientRect().height)}`))
await step('폰 노트와 글 도구', async () => {
  await ph.waitForSelector('.tabbar', { timeout: 15000 }); await ph.waitForSelector('.today .pt-l'); await wait(400); await shot(ph, '10_폰-오늘'); const s0 = await small(ph, '.today button')
  const hd = await ph.evaluate(() => { const d = document.querySelector('.td-h'); return { cut: d.scrollWidth > d.clientWidth + 1, over: document.documentElement.scrollWidth > innerWidth } })
  await ph.tap('.pt-l:has-text("오늘 노트")'); await ph.waitForSelector('.nts .cm-content'); await wait(300); const before = !!(await ph.$('.mdtools')); await ph.tap('.nts .cm-content'); await end(ph); await ph.waitForSelector('.mdtools')
  await ph.keyboard.press('Enter'); await ph.keyboard.type('폰에서'); await ph.tap('.mdtools [aria-label="체크 칸"]'); const f1 = await ph.evaluate(() => window.__fbEditor.hasFocus); await ph.tap('.mdtools [aria-label="목록"]'); await ph.tap('.mdtools [aria-label="굵게"]'); await ph.keyboard.type('굵은 말'); await shot(ph, '11_폰-노트-글-도구')
  const s1 = await small(ph, '.mdtools button, .nts button:not(.mdbar button)'); const tab = await ph.evaluate(() => { const t = document.querySelector('.tabbar'); return !!t && getComputedStyle(t).display !== 'none' })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  await end(ph); await ph.setInputFiles('.ntpane input[type=file]', { name: '사진.png', mimeType: 'image/png', buffer: png }); const pic = await until(() => /!\[사진\]\(첨부\/사진\.png\)/.test(md()) && existsSync(join(root, DIR, '첨부/사진.png')))
  const img = await until(() => ph.evaluate(() => { const i = document.querySelector('.nts .lp-img img'); return !!i && i.naturalWidth > 0 }))
  await ph.evaluate(() => window.__fbEditor.focus()); await ph.waitForSelector('.mdtools'); await ph.tap('.mdtools [aria-label="자판 내리기"]'); const gone = await until(async () => !(await ph.$('.mdtools')))
  const line = await until(() => md().split('\n').find((l) => /폰에서/.test(l))); check('폰 노트와 글 도구', { s0, hd, before, f1, s1, tab, pic, img, gone, line, ok: !s0.length && !hd.over && !hd.cut && !before && f1 && !s1.length && !tab && !!pic && !!img && !!gone && line === '- 폰에서**굵은 말**' })
})
await step('폰 적기 칸', async () => {
  await ph.tap('.nts .td-h .rb >> nth=0'); await ph.tap('.pcap'); await ph.fill('[data-capture] textarea', '적기 칸으로 적은 생각'); const s = await small(ph, '[data-capture] button'); await shot(ph, '12_폰-적기-칸'); await ph.tap('[data-cap-note]')
  const put = await until(() => md().endsWith('- 적기 칸으로 적은 생각\n')); const inbox = existsSync(join(root, 'todo.md')) && /적은 생각/.test(readFileSync(join(root, 'todo.md'), 'utf8'))
  await until(async () => !(await ph.$('[data-capture]'))); if (await ph.$('.nts')) await ph.tap('.nts .td-h .rb >> nth=0'); await ph.tap('.pcap'); await ph.fill('[data-capture] textarea', '우유'); const to = await ph.textContent('[data-capture] [data-ch=folder]'); await shot(ph, '13_폰-넣을-곳'); await ph.fill('[data-capture] textarea', ''); await ph.reload(); await ph.waitForSelector('.today .pt-l')
  check('폰 적기 칸', { put, inbox, s, to, ok: !!put && !inbox && !s.length && /프로젝트 없음/.test(to) })
})
await step('폰 끊긴 채 적기', async () => {
  await ph.tap('.pt-l:has-text("오늘 노트")'); await ph.waitForSelector('.nts .cm-content'); await wait(500); await ph.context().setOffline(true)
  await ph.tap('.nts .cm-content'); await end(ph); await ph.keyboard.type('끊긴 채 적은 줄'); const held = await until(async () => /이어지면 보내요/.test((await txt(ph, '.nts .nt-st')).join()), 40); await shot(ph, '14_폰-끊긴-채-적기'); const none = !/끊긴 채/.test(md())
  writeFileSync(file(today), md().replace('- 둘째', '- 둘째(맥에서)'))
  await ph.tap('.nts .td-h .rb >> nth=0'); const band = await until(async () => /적어 둔 1개/.test((await txt(ph, '.td-off')).join())); await shot(ph, '15_폰-끊김-띠')
  await ph.context().setOffline(false); await ph.reload(); const sent = await until(() => /끊긴 채 적은 줄/.test(md()) && /둘째\(맥에서\)/.test(md()), 50); await wait(800)
  const n = md().split('끊긴 채 적은 줄').length - 1, files = readdirSync(join(root, DIR)).filter((x) => x.endsWith('.md')); check('폰 끊긴 채 적기', { held, none, band, sent, n, files, md: md(), ok: !!held && none && !!band && !!sent && n === 1 && files.length === 2 })
})
await step('폰 찾기', async () => {
  await until(async () => !!(await ph.$('.col.today'))); if (await ph.$('.nts')) await wait(100); else await ph.tap('.pt-l:has-text("오늘 노트")')   // PO · 플래너 오른쪽 위는 오케스트레이터 얼굴 — 글 찾기는 노트 화면과 폰 홈에 있다
  await ph.tap('.nts .td-h [aria-label="글 찾기"]'); await ph.fill('.fdpage .fd-in input', '환불'); await until(async () => (await ph.$$('.fdpage .fd-hit')).length === 2); await ph.tap('.fdpage .fd-arch'); const l = await until(async () => { const x = await txt(ph, '.fdpage .fd-hit .n'); return x.length === 3 ? x : null }); await shot(ph, '16_폰-찾기')
  const s = await small(ph, '.fdpage button, .fdpage .fd-arch'), over = await ph.evaluate(() => document.documentElement.scrollWidth > innerWidth), wh = await ph.$$eval('.fdpage .fd-hit .wh', (l) => l.filter((x) => x.offsetWidth).map((x) => x.textContent))
  await ph.tap('.fdpage .fd-hit:has-text("수강생-안내문")'); const at = await until(async () => { const h = await hit(ph); return h?.in ? h : null }); const kb = await ph.evaluate(() => window.__fbEditor.hasFocus); await shot(ph, '17_폰-그-줄로')
  check('폰 찾기', { l, wh, s, over, at, kb, ok: l?.length === 3 && wh.length === 3 && !s.length && !over && at?.t === '환불' && !kb })
})
await step('폰 홈에서 찾기', async () => {
  await ph.reload(); await until(async () => !!(await ph.$('.tabbar, .docwrap .hdr .rb'))); for (let i = 0; i < 3 && !(await ph.locator('.tabbar:visible').count()); i++) { await ph.evaluate(() => document.querySelector('.docwrap .hdr .rb, [data-th-back]')?.click()); await wait(500) } await ph.tap('.tabbar [data-tab="proj"]'); await ph.tap('.drawer.left .lfind input'); await ph.fill('.drawer.left .lfind input', '환불'); await wait(200); await shot(ph, '18_폰-홈-찾기'); await ph.tap('.fdline'); const l = await until(async () => { const x = await ph.$$('.fdpage .fd-hit'); return x.length || null }); check('폰 홈에서 찾기', { l, ok: !!l })
})
console.log(JSON.stringify(out, null, 1)); console.log(ok ? 'PASS · 노트' : 'FAIL · 노트'); await br.close(); host.kill(); process.exit(ok ? 0 : 1)
