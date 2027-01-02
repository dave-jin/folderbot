// TD · 할 일 상세 편집과 섹션 (2026-12-26 Dave «더블 클릭하면 상세 할일 편집이 나오고 거기서 이름, 내용 첨부, 링크 등 모두 수정하고 싶어» · 승인 시안 `03_디자인/2026-12-26_할일-상세-편집-시안`)
// ① OT · 2027-01-02 — 한 번 누르거나 Enter 면 그 일의 칸(문서 · 대화)이 선다. 칸은 줄을 안 가리고 화면 안에 선다. 다른 자리로 가면 걷힌다(떠 있던 창과 두 번 누르기는 없어졌다)
// ② 이름 · 첫 행동 · 내용은 저절로 적히고 ⌘Z 는 방금 것만 무른다. 닫으면서도 적던 글을 잃지 않는다. 다시 읽어도 치는 글을 안 덮는다
// ③ 속성: 할 날 · 걸리는 시간 · 마감 · 중요 · 태그 · 섹션 · 폴더 — 고르면 바로 적히고 창은 그대로 있다
// ④ 링크와 첨부: ⌘V 로 주소는 링크, 그림은 첨부. 창 없이 줄만 골라도 된다. 볼트 안 문서는 베끼지 않고 가리킨다
// ⑤ 섹션: 더하기 · 이름 · 차례 · 지우기(할 일은 남는다) · 끌어 옮기기
// ⑥ 폴더의 할 일 칸도 같은 창 · 폰은 전체 화면이고 누를 것은 44px
// 고치기 전 판(main ce3796d)에는 `.tkd` 가 없어 처음부터 빨갛다. 실패면 exit 1.
import { phoneTab } from './fixtures/phone.mjs'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-')
const A = '2. Projects/사업_자문', B = '3. Area/사업_뉴스레터', I = ''   // PO · 폴더 없는 일은 볼트 맨 위 todo.md 에 산다
for (const d of ['1. Inbox', A, B, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'), ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, T = new Date(), day = (n) => ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + n))
for (const d of [A, B]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
writeFileSync(join(root, A, '계약서-초안.md'), '# 계약서 초안\n')
writeFileSync(join(root, A, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 계약서 읽기: 조항을 하나씩 본다 — 약 30분 · 첫 행동: 메일 열기 → 12/11 03:13: 초안을 받았다 → 12/12 9:00: 고칠 곳을 보냈다 📅 ${day(3)}\n- [ ] 견적서 고치기: 약 30분 ⏳ ${day(0)}\n- [ ] 회의록 보내기\n\n## 준비\n- [ ] 자료 모으기\n\n## 완료\n`)
writeFileSync(join(root, B, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 첫 문단 쓰기\n\n## 완료\n')
writeFileSync(join(root, I, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 겨울 코트 맡기기\n\n## 완료\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.TD_PORT || 7533), SHOTS = process.env.TS_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const ida = (await api('/bots/start', { rel: A })).id, idb = (await api('/bots/start', { rel: B })).id
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 24) => { for (let i = 0; i < n; i++) { const v = await Promise.resolve(f()).catch(() => null); if (v) return v; await wait(200) } return null }
const md = (d) => readFileSync(join(root, d, 'todo.md'), 'utf8'), line = (d, t) => md(d).split('\n').find((l) => l.includes(t)) ?? ''
const det = async (d, t) => { const L = md(d).split('\n'), n = L.findIndex((l) => l.includes(t)); return api(`/todo/detail?botId=${d === A ? ida : d === B ? idb : 'inbox'}&line=${n}&title=${encodeURIComponent(t)}`) }
const shot = async (pg, n) => { if (SHOTS) { await wait(250); await pg.screenshot({ path: join(SHOTS, `${n}.png`) }) } }
const out = {}; let ok = true, cur
const check = (k, v) => { out[k] = v; if (!v || v.ok === false) ok = false }
const step = async (k, f) => { try { await f() } catch (e) { check(k, { ok: false, err: String(e.message ?? e).split('\n').slice(0, 3).join(' ') }); await shot(cur, `x-${k}`) } }
const open = async (vp, mobile, theme = 'dark') => { const cx = await br.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, ...(mobile ? { isMobile: true, hasTouch: true } : {}) }); await cx.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme); const pg = await cx.newPage(); pg.setDefaultTimeout(6000); await pg.route('**/api/preview**', (r) => r.fulfill({ json: { meta: { title: '계약 일정표', host: 'example.com', url: 'https://example.com/plan' } } })); await pg.goto(base + '/'); return pg }
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC'
/** 붙여넣기 — 글이나 그림을 지금 초점이 있는 자리에 */
const paste = (pg, d) => pg.evaluate(({ text, png }) => { const dt = new DataTransfer(); if (text) dt.setData('text/plain', text); if (png) dt.items.add(new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], '화면.png', { type: 'image/png' })); (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) }, d)
const mac = await open({ width: 1440, height: 900 }), errs = []; cur = mac; mac.on('pageerror', (e) => errs.push(e.message))
const row = (t, pg = mac) => pg.locator('.pl-all .pl-row', { hasText: t }).first(), win = (pg = mac) => pg.locator('.tkd'), box = (l) => l.boundingBox()
const chip = (k) => mac.click(`.tkd .tkd-c[data-k=${k}]`), pick = (t) => mac.locator('.menu button', { hasText: t }).last().click(), blur = () => mac.click('.tkd-b', { position: { x: 6, y: 6 } })
/** 그 일에서 나간다 — 오늘로 갔다가 모든 일로 돌아온다. 나가 있는 동안 칸이 몇 개 서 있었는지 돌려준다 */
const away = async () => { await mac.click('[data-nav="today"]'); await until(async () => (await win().count()) === 0, 12); const n = await win().count(); await mac.click('[data-nav="all"]'); await mac.waitForSelector('.pl-all .pl-row'); await wait(200); return n }

/** 폰 — 머리의 «문서» 로 넘기고, ‹ 로 나온다 */
const doc = (pg) => pg.locator('.th-v button', { hasText: '문서' }).tap(), back2 = (pg) => pg.locator('[data-th-back]:visible').last().tap()
await step('열기', async () => {
  await mac.waitForSelector('.planner .td-grid', { timeout: 15000 }); await mac.click('[data-nav="all"]'); await row('계약서 읽기').waitFor()
  await row('계약서 읽기').locator('.b').click(); await wait(350); const one = await win().count()
  await row('계약서 읽기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd .cm-content'); await until(async () => /조항을/.test(await mac.locator('.tkd .cm-content').innerText()))
  const w = await box(win()), r = await box(row('계약서 읽기').locator('.b')); await shot(mac, '01_맥-상세')
  const seen = { nm: await mac.inputValue('.tkd .nm'), first: await mac.inputValue('.tkd-1 textarea'), body: (await mac.locator('.tkd .cm-content').innerText()).trim(), len: await mac.locator('.tkd-c[data-k=len]').innerText() }
  await mac.click('.tkd-f1'); const past = await mac.locator('.tkd-past li').count(), top = await mac.locator('.tkd-past li').first().innerText(); await shot(mac, '02_맥-경위')
  const shut = await away(), same = line(A, '계약서 읽기').includes('→ 12/11 03:13: 초안을 받았다')
  await row('계약서 읽기').locator('.b').focus(); await mac.keyboard.press('Enter'); await wait(300); const enter = await win().count(); await away()
  const clear = w.x >= r.x + r.width - 40 || w.x + w.width <= r.x + 1
  check('열기', { one, seen, past, top, shut, same, enter, clear, ok: one === 1 && seen.nm === '계약서 읽기' && seen.first === '메일 열기' && seen.body === '조항을 하나씩 본다' && seen.len === '30분' && past === 2 && /고칠 곳/.test(top) && shut === 0 && same && enter === 1 && w.y >= 0 && w.y + w.height <= 900 })
})
await step('글 고치기', async () => {
  await row('계약서 읽기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd .cm-content')
  await mac.fill('.tkd .nm', '계약서 다시 읽기'); await mac.press('.tkd .nm', 'Enter'); const name = await until(() => /- \[ \] 계약서 다시 읽기/.test(md(A))); await wait(1500); const kept = await win().count()
  await mac.click('.tkd .cm-content'); await mac.keyboard.press('Meta+End'); await mac.keyboard.press('End'); await mac.keyboard.type('\n## 정할 것\n- [ ] 금액\n날짜'); await wait(200); await blur()
  const body = await until(async () => /## 정할 것\n- \[ \] 금액\n- \[ \] 날짜/.test((await det(A, '계약서 다시 읽기'))?.body ?? '')); await wait(300); await shot(mac, '03_맥-내용')
  const plain = md(A).split('\n').filter((l) => /정할 것/.test(l)).length <= 1 && !/^## 정할 것/m.test(md(A))
  // 내용의 네모를 누르면 하위 할 일이 끝난다
  await mac.locator('.tkd .lp-check').first().click(); await wait(200); await blur(); const sub = await until(async () => /- \[x\] 금액/.test((await det(A, '계약서 다시 읽기')).body))
  // 첫 행동을 치다가 그대로 닫아도 남는다
  await mac.fill('.tkd-1 textarea', '3쪽 열기'); const w0 = await away(); const kept2 = await until(async () => (await det(A, '계약서 다시 읽기')).first === '3쪽 열기'); await wait(300)
  await mac.keyboard.press('Meta+z'); const undo = await until(async () => { const d = await det(A, '계약서 읽기'); return d?.first === '메일 열기' })
  check('글 고치기', { name, kept, body, plain, sub, kept2, w0, undo, ok: !!name && kept === 1 && !!body && plain && !!sub && !!kept2 && w0 === 0 && !!undo })
})
await step('속성', async () => {
  const t = '견적서 고치기'; await row('회의록 보내기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd .cm-content'); await wait(300)
  await chip('due'); await shot(mac, '04_맥-마감'); await pick('내일'); const due = await until(() => line(A, '회의록').includes(`📅 ${day(1)}`)); await wait(300)
  await chip('len'); await mac.locator('.menu.tkd-len .stp button').last().click(); const len = await until(async () => (await det(A, '회의록 보내기')).min > 0); await mac.keyboard.press('Escape'); const still = await win().count()
  await mac.click('.tkd [aria-label="중요"]'); const flag = await until(async () => (await det(A, '회의록 보내기')).flag)
  await chip('tag'); await mac.fill('.menu.td-fold input', '법무'); await mac.keyboard.press('Enter'); const tag = await until(async () => (await det(A, '회의록 보내기')).tags.includes('법무')); await mac.keyboard.press('Escape'); await wait(200)
  await chip('sec'); await shot(mac, '05_맥-섹션'); await pick('준비'); const sec = await until(async () => (await det(A, '회의록 보내기')).section === '준비')
  await chip('day'); await pick('오늘'); const plan = await until(() => line(A, '회의록').includes(`⏳ ${day(0)}`)); await wait(300); await shot(mac, '06_맥-속성')
  await mac.keyboard.press('Meta+z'); const back = await until(() => !line(A, '회의록').includes('⏳')); const open1 = await win().count()
  await chip('folder'); await mac.locator('.menu.td-fold button', { hasText: '뉴스레터' }).first().click(); const fold = await until(() => line(B, '회의록').includes(`📅 ${day(1)}`)); await wait(1300); const open2 = await win().count(), nm = await mac.inputValue('.tkd .nm')
  const all = await det(B, '회의록 보내기'); await away()
  await wait(300); await shot(mac, '07_맥-줄-표시')
  check('속성', { t, due, len, still, flag, tag, sec, plan, back, open1, fold, open2, nm, all: { flag: all.flag, tags: all.tags }, ok: !!due && !!len && still === 1 && !!flag && !!tag && !!sec && !!plan && !!back && open1 === 1 && !!fold && open2 === 1 && nm === '회의록 보내기' && all.flag && all.tags[0] === '법무' })
})
await step('링크와 첨부', async () => {
  await row('자료 모으기').locator('.b').click(); await wait(200); await paste(mac, { text: 'https://example.com/plan' }); const link = await until(async () => (await det(A, '자료 모으기')).links[0]?.title === '계약 일정표', 30)
  await row('자료 모으기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd-l'); await blur(); await paste(mac, { png: PNG }); const pic = await until(async () => (await det(A, '자료 모으기')).files[0]?.image); await mac.waitForSelector('.tkd-a img')
  await mac.click('.tkd .cm-content'); await paste(mac, { text: 'https://example.com/b' }); await wait(300); const inBody = (await det(A, '자료 모으기')).links.length === 1   // 글 칸에 붙인 주소는 글이다
  await mac.click('.tkd [aria-label="파일 붙이기"]'); await pick('볼트 문서'); await mac.fill('.tkd-cite input', '계약서'); await mac.locator('.tkd-cite button', { hasText: '계약서-초안' }).first().click()
  const cite = await until(async () => { const f = (await det(A, '자료 모으기')).files; return f.length === 2 && !f[1].own && f[1].rel === '계약서-초안.md' }); await wait(300); await shot(mac, '08_맥-링크-첨부')
  const imgOk = await mac.locator('.tkd-a img').first().evaluate((e) => e.complete && e.naturalWidth > 0); await mac.locator('.tkd-a.im .o').click(); const look = await mac.waitForSelector('.tkd-look img').then(() => 1); await mac.keyboard.press('Escape'); await wait(200); const still = await win().count()
  await mac.hover('.tkd-l'); await mac.locator('.tkd-l .ib').click(); const gone = await until(async () => !(await det(A, '자료 모으기')).links.length); await wait(300); await blur(); await mac.keyboard.press('Meta+z'); const back = await until(async () => (await det(A, '자료 모으기')).links.length === 1)
  const files = readdirSync(join(root, A, 'todo.assets')).filter((f) => /\.png$/.test(f)).length; await away()
  const mark = await row('자료 모으기').locator('.mk').getAttribute('aria-label')
  check('링크와 첨부', { link, pic, inBody, cite, imgOk, look, still, gone, back, files, mark, ok: !!link && !!pic && inBody && !!cite && imgOk && !!look && still === 1 && !!gone && !!back && files === 1 && /링크 1 · 첨부 2/.test(mark) })
})
await step('끝냄과 지우기', async () => {
  await row('첫 문단 쓰기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd'); await mac.click('.th .th-c'); const done = await until(() => /- \[x\] 첫 문단 쓰기/.test(md(B))); const shut = await until(() => mac.$('.th .th-c input:checked'))   // OT · 칸은 그대로 서 있고 체크만 된다(되돌리기 알림)
  await row('겨울 코트').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd'); await mac.click('.tkd [aria-label="더 보기"]'); await pick('지우기'); const del = await until(() => !md(I).includes('겨울 코트')); await until(async () => (await win().count()) === 0); await mac.click('.toast button:has-text("되돌리기")'); const back = await until(() => md(I).includes('겨울 코트'))
  check('끝냄과 지우기', { done, shut, del, back, ok: !!done && !!shut && !!del && !!back })
})
await step('적다가 닫기', async () => {
  await row('자료 모으기').locator('.b').click({ position: { x: 16, y: 8 } }); await mac.waitForSelector('.tkd .cm-content'); await wait(300); await mac.click('.tkd .cm-content'); await mac.keyboard.press('Meta+End'); await mac.keyboard.type('\n마지막 줄'); const shut = await away()
  const kept = await until(async () => /마지막 줄/.test((await det(A, '자료 모으기')).body)); check('적다가 닫기', { kept, shut, ok: !!kept && shut === 0 })
})
await step('적던 글 지키기', async () => {
  writeFileSync(join(root, I, 'todo.md'), md(I).replace('## 할 일\n', '## 할 일\n- [ ] 글 지키기: 처음 글\n- [ ] 같은 일: 약 30분 · 첫 행동: 하나 열기\n- [ ] 같은 일: 약 30분 · 첫 행동: 둘 열기\n')); await row('글 지키기').waitFor()
  const ed = mac.locator('.tkd .cm-content'), show = async (t) => { await row(t).locator('.b').click({ position: { x: 16, y: 8 } }); await ed.waitFor(); await wait(300) }, type = async (t) => { await ed.click(); await mac.keyboard.press('Meta+End'); await mac.keyboard.type(t) }
  // 저장이 막힌 채 닫아도, 다시 열면 적던 글이 살아난다
  await show('글 지키기'); await mac.route('**/api/today', (r) => r.abort()); await type('\n끊긴 사이 적은 글'); const gone = await away(); await wait(500); const none = !/끊긴 사이/.test((await det(I, '글 지키기')).body), held = await mac.evaluate(() => /끊긴 사이/.test(localStorage.getItem('fb:td-lost') ?? ''))
  await mac.unroute('**/api/today'); await show('글 지키기'); const alive = await until(async () => /끊긴 사이 적은 글/.test(await ed.innerText())), sent = await until(async () => /처음 글\n끊긴 사이 적은 글/.test((await det(I, '글 지키기')).body)), clean = await until(() => mac.evaluate(() => !localStorage.getItem('fb:td-lost')))
  // 늦게 온 읽기가 방금 친 글을 덮지 않는다
  await wait(600); let slow = 0; await mac.route('**/api/todo/detail**', async (r) => { const a = await r.fetch(); slow++; await wait(2500); await r.fulfill({ response: a }).catch(() => {}) })
  writeFileSync(join(root, I, 'todo.md'), md(I) + '\n'); await until(() => slow > 0); await type('\n방금 친 글'); await blur(); await wait(3200); const stay = /방금 친 글/.test(await ed.innerText()); await mac.unroute('**/api/todo/detail**'); const saved = await until(async () => /방금 친 글/.test((await det(I, '글 지키기')).body))
  // 봇이 이름을 바꿔도 창이 남고 새 이름을 보인다
  writeFileSync(join(root, I, 'todo.md'), md(I).replace('- [ ] 글 지키기', '- [ ] 봇이 고친 이름')); const nm = await until(async () => (await mac.inputValue('.tkd .nm')) === '봇이 고친 이름'); await wait(1300); const still = await win().count(); await away()
  // 제목이 같은 둘째를 열면 둘째가 열린다
  await mac.locator('.pl-all .pl-row', { hasText: '같은 일' }).nth(1).locator('.b').click({ position: { x: 16, y: 8 } }); await ed.waitFor(); await wait(300); const twin = await mac.inputValue('.tkd-1 textarea'); await mac.fill('.tkd-1 textarea', '셋 열기'); await away(); const twinSaved = await until(() => /하나 열기[\s\S]*셋 열기/.test(md(I)) && !/둘 열기/.test(md(I)))
  check('적던 글 지키기', { gone, none, held, alive, sent, clean, slow, stay, saved, nm, still, twin, twinSaved, ok: gone === 0 && none && held && !!alive && !!sent && !!clean && stay && !!saved && !!nm && still === 1 && twin === '둘 열기' && !!twinSaved })
})
await step('섹션 — 계획', async () => {
  const g = mac.locator(`section[data-g="f:${ida}"]`), heads = () => g.locator('.sech2 b').allInnerTexts(), menu = async (n, t) => { await g.locator(`.sech2[data-sec="${n}"]`).hover(); await g.locator(`.sech2[data-sec="${n}"] .op`).click(); await mac.locator('.menu button', { hasText: t }).click() }
  const add = async (n) => { await g.locator('.pl-gh').hover(); await g.locator('.pl-gh [title="섹션 추가"]').click(); await mac.keyboard.type(n); await mac.keyboard.press('Enter') }
  await add('마무리'); const made = await until(() => /^## 마무리$/m.test(md(A))); await until(async () => (await heads()).length === 2); const h1 = await heads(), undone = md(A).indexOf('## 마무리') < md(A).indexOf('## 완료'); await wait(300); await shot(mac, '10_맥-섹션')
  await menu('마무리', '위로'); const up = await until(() => md(A).indexOf('## 마무리') < md(A).indexOf('## 준비')); await until(async () => (await heads())[0] === '마무리'); const h2 = await heads()
  await menu('마무리', '이름 바꾸기'); await mac.keyboard.type('정리'); await mac.keyboard.press('Enter'); const name = await until(() => /^## 정리$/m.test(md(A)) && !/마무리/.test(md(A)))
  writeFileSync(join(root, B, 'todo.md'), md(B).replace('## 할 일\n', '## 할 일\n- [ ] 둘째 문단 쓰기\n')); await mac.locator(`section[data-g="f:${idb}"] .pl-gh`).waitFor()
  // 끌어서 섹션으로 · 섹션 밖으로
  const go = async (a, b) => { const p = await box(a), q = await box(b); await mac.mouse.move(p.x + 60, p.y + 16); await mac.mouse.down(); await mac.mouse.move(p.x + 70, p.y + 24, { steps: 3 }); await mac.mouse.move(q.x + 90, q.y + 14, { steps: 8 }); await wait(120); await mac.mouse.up() }
  await until(async () => (await heads()).includes('정리')); await go(row('자료 모으기').locator('.b'), g.locator('.sech2[data-sec="정리"]')); const drag = await until(async () => (await det(A, '자료 모으기')).section === '정리'); await wait(400); await shot(mac, '11_맥-섹션-끌기')
  await go(row('자료 모으기').locator('.b'), mac.locator(`section[data-g="f:${idb}"] .pl-gh`)); const other = await until(() => /자료 모으기/.test(md(B))); await wait(300); await mac.keyboard.press('Meta+z'); const back = await until(async () => (await det(A, '자료 모으기'))?.section === '정리')
  await menu('정리', '섹션 지우기'); const drop = await until(() => !/^## 정리$/m.test(md(A))), left = /자료 모으기/.test(md(A)); await wait(300); await mac.keyboard.press('Meta+z'); const back2 = await until(async () => /^## 정리$/m.test(md(A)) && (await det(A, '자료 모으기')).section === '정리')
  check('섹션 — 계획', { made, h1, undone, up, h2, name, drag, other, back, drop, left, back2, ok: !!made && h1.join() === '준비,마무리' && undone && !!up && h2.join() === '마무리,준비' && !!name && !!drag && !!other && !!back && !!drop && left && !!back2 })
})
await step('폴더의 할 일 칸', async () => {
  await mac.evaluate((b) => { location.hash = `#bot=${b}` }, ida); await mac.waitForSelector('.panel .todo'); await wait(500)
  const r = (t) => mac.locator('.panel .todo', { hasText: t }).first(); await shot(mac, '12_맥-폴더')
  await r('자료 모으기').click(); await wait(300); const one = await win().count(); await paste(mac, { text: 'https://example.com/c' }); const link = await until(async () => (await det(A, '자료 모으기')).links.length === 2, 30)
  await r('자료 모으기').click(); await mac.waitForSelector('.tkd .cm-content'); await until(async () => (await mac.inputValue('.tkd .nm')) === '자료 모으기'); await wait(300); const w = await box(win()); await shot(mac, '13_맥-폴더-상세')
  await chip('due'); await pick('내일'); const due = await until(() => line(A, '자료 모으기').includes(`📅 ${day(1)}`)); const still = await win().count(); await blur(); await mac.keyboard.press('Meta+z'); const back = await until(() => !line(A, '자료 모으기').includes('📅'))
  // 이름을 고치자마자 닫으면 늦은 답이 닫은 창을 다시 열지 않는다
  await mac.route('**/api/today', async (q) => { await wait(900); await q.continue().catch(() => {}) }); await r('자료 모으기').click(); await mac.waitForSelector('.tkd .cm-content'); await wait(300); await mac.fill('.tkd .nm', '자료 모두 모으기'); await mac.click('[data-nav="today"]'); const renamed = await until(() => /자료 모두 모으기/.test(md(A))); await wait(1200); const again = await win().count(); await mac.unroute('**/api/today')
  await mac.evaluate((b) => { location.hash = `#bot=${b}` }, ida); await r('자료 모두 모으기').waitFor(); await r('자료 모두 모으기').click(); await mac.waitForSelector('.tkd .nm'); await wait(300); await blur(); await mac.keyboard.press('Meta+z'); await until(() => /- \[ \] 자료 모으기/.test(md(A))); await wait(400)
  await mac.click('.panel .secadd'); await mac.keyboard.type('나중에'); await mac.keyboard.press('Enter'); const sec = await until(() => /^## 나중에$/m.test(md(A))); const seen = await until(async () => (await mac.locator('.panel .sech2 b').allInnerTexts()).includes('나중에')); await wait(300)
  // 끌어서 빈 섹션으로
  const a = await box(r('자료 모으기')), b = await box(mac.locator('.panel .sech2[data-sec="나중에"]')); await mac.mouse.move(a.x + 60, a.y + 12); await mac.mouse.down(); await mac.mouse.move(a.x + 66, a.y + 20, { steps: 3 }); await mac.mouse.move(b.x + 40, b.y + 12, { steps: 8 }); await wait(120); await mac.mouse.up(); const drag = await until(async () => (await det(A, '자료 모으기')).section === '나중에'); await wait(400); await shot(mac, '14_맥-폴더-섹션')
  check('폴더의 할 일 칸', { renamed, again, one, link, w, due, still, back, sec, seen, drag, ok: one === 1 && !!link && w.x >= 0 && w.x + w.width <= 1440 && !!due && still === 1 && !!back && !!renamed && again === 0 && !!sec && !!seen && !!drag })
})
await step('폰', async () => {
  const ph = await open({ width: 390, height: 844 }, true); cur = ph; ph.on('pageerror', (e) => errs.push(e.message)); await ph.waitForSelector('.tabbar'); await ph.tap('[data-tab="all"]'); await ph.waitForSelector('.pt-gh.fo .t'); for (const b of await ph.$$('.pt-gh.fo .t[aria-expanded=false]')) await b.tap(); await row('자료 모으기', ph).waitFor()
  await row('자료 모으기', ph).locator('.b').tap(); await doc(ph); await ph.waitForSelector('.tkd.ph .tkd-l'); await wait(500); await shot(ph, '20_폰-상세'); const w = await box(win(ph))
  const small = await ph.$$eval('.tkd.ph button, .tkd.ph a', (l) => l.filter((e) => e.offsetParent && !e.closest('.cm-editor')).map((e) => { const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after').position === 'absolute' ? 16 : 0; return [e.getAttribute('aria-label') ?? e.textContent, Math.round(r.width + a), Math.round(r.height + a)] }).filter((x) => x[1] < 44 || x[2] < 44))
  const wide = await ph.evaluate(() => document.documentElement.scrollWidth); await ph.tap('.tkd.ph .pl-plus'); await wait(200); const menu = await ph.$$eval('.menu.tkd-m button', (l) => l.map((e) => e.textContent)); await shot(ph, '21_폰-첨부'); await ph.keyboard.press('Escape'); await wait(150)
  await ph.fill('.tkd.ph .nm', '자료 다 모으기'); await back2(ph); const name = await until(() => md(A).includes('자료 다 모으기')); const shut = await until(async () => (await win(ph).count()) === 0)
  check('폰', { w, small, wide, menu, name, shut, ok: w.x === 0 && w.y > 90 && w.width === 390 && w.y + w.height === 844 && !small.length && wide === 390 && menu.length === 5 && !!name && !!shut })
  // 폴더의 «할 일» 탭도 한 번 누르면 같은 화면
  await phoneTab(ph, ida, 'todo'); await ph.waitForSelector('.ptodo'); await wait(300); await shot(ph, '22_폰-폴더-할일'); await ph.locator('.ptodo', { hasText: '자료 다 모으기' }).tap(); await doc(ph); await ph.waitForSelector('.tkd.ph'); const inTab = await ph.inputValue('.tkd.ph .nm'); await back2(ph); const op = await ph.locator('.sech2 .op').first().boundingBox()
  check('폰 — 폴더', { inTab, op, ok: inTab === '자료 다 모으기' && op.width >= 44 && op.height >= 44 })
  await ph.context().close(); cur = mac
})
check('화면 오류', { errs, ok: errs.length === 0 })
await br.close(); host.kill()
for (const [k, v] of Object.entries(out)) console.log(v.ok === false ? '✗' : '✓', k, v.ok === false ? JSON.stringify(v) : '')
console.log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1)
