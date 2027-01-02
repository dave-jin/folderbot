// OT · 할 일 하나에 대화 하나 (2027-01-02 Dave «3단계까지 이어서» · 승인 시안 `03_디자인/2027-01-02_할-일-하나에-대화-하나-시안/할일-대화-시안_2.html`)
// ① 자리 넷 — 오늘 · 모든 일 · 프로젝트 · 관리자. 폰은 탭 셋과 관리자 얼굴. 어느 자리에서나 «새로 적기»
// ② 바로 대화 — 프로젝트를 고르지 않고 시작한다. todo.md 에는 안 적힌다 · 관리자 말과 섞이지 않는다
// ③ 프로젝트 제안 — 첫 답 뒤에 한 번 · [넣기] 면 대화가 그 프로젝트로 가고 되돌릴 수 있다 · 애매하면 안 묻는다 · 그냥 두면 다시 안 묻는다
// ④ 담기 — todo.md 에 한 줄 · 열어 말을 걸면 그때 대화가 생긴다 · 대화를 할 일로 남긴다
// ⑤ 옮기기 — 할 일을 옮기면 대화와 쓰다 만 글이 따라간다 · 앞말을 기억한다 · 이미 프로젝트에 든 것은 한 번 더 묻는다 · 대화만 옮기기
// ⑥ 새로 시작 — 앞 대화는 «지난 대화» 로 남고 할 일에는 대화가 하나만 보인다
// ⑦ 중간 폭 1100 · 900 — 머리가 잘리지 않는다 · 폰 390 — 누를 것 44px · 옆으로 안 넘침 · 목록 끝이 알약에 안 가린다
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n)), root = tmp('fb-vault-')
const A = '1. Projects/2027-03_이사-새집', N = '2. Area/사업_뉴스레터'
for (const d of ['0. Inbox', A, N, '3. Resources', '4. Archive']) mkdirSync(join(root, d), { recursive: true })
const p2 = (n) => String(n).padStart(2, '0'), T = new Date(), today = `${T.getFullYear()}-${p2(T.getMonth() + 1)}-${p2(T.getDate())}`
for (const d of [A, N]) writeFileSync(join(root, d, 'CLAUDE.md'), '# x\n')
const todo = (d, l) => writeFileSync(join(root, d, 'todo.md'), `# todo\n\n## 할 일\n${l.map((x) => `- [ ] ${x}`).join('\n')}\n\n## 완료\n`)
todo(A, [`이삿짐 견적 비교하기: 약 20분 ⏳ ${today}`, ...Array.from({ length: 14 }, (_, i) => `짐 싸기 ${i + 1}번 방`)]); todo(N, [`1월호 첫 문단 쓰기: 약 25분 ⏳ ${today}`])
writeFileSync(join(root, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 부모님 선물 고르기 ⏳ ${today}\n`)
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), CLAUDE_CONFIG_DIR: tmp('fb-claude-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_GOG_BIN: '/nonexistent/gog', FOLDERBOT_CODEX_BIN: '/nonexistent/codex', FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1' }
const PORT = Number(process.env.OT_PORT || 7587), SHOTS = process.env.OT_SHOTS, base = `http://127.0.0.1:${PORT}`; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json().catch(() => null) }
for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const ida = (await api('/bots/start', { rel: A })).id, idn = (await api('/bots/start', { rel: N })).id
const { chromium } = await import('playwright-core'), br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
let bad = 0; const errs = [], ok = (n, v, x) => { console.log(`${v ? '✅' : '❌'} ${n}${v || x === undefined ? '' : ` — ${JSON.stringify(x)}`}`); if (!v) bad++ }
const open = async (w, h, phone) => { const c = await br.newContext({ viewport: { width: w, height: h }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) }); await c.addInitScript(() => localStorage.setItem('folderbot:token', 'x')); const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(base + '/'); await p.waitForSelector('.planner .pl-row, .planner .pt-row'); await wait(400); return p }
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${n}.png`) }) }
const all = async () => Object.entries((await api('/state')).sessionsByBot).flatMap(([b, l]) => l.map((s) => ({ ...s, at: b }))), ses = async (id) => (await all()).find((s) => s.id === id)
const sid = (p) => p.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('s')), till = async (f, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t0 > ms) return v; await wait(80) } }
const rec = (id) => JSON.parse(readFileSync(join(env.FOLDERBOT_DATA, 'sessions', `${id}.json`), 'utf8')), root0 = () => readFileSync(join(root, 'todo.md'), 'utf8'), inA = () => readFileSync(join(root, A, 'todo.md'), 'utf8')
const talk = async (p, text, phone) => { if (phone) { await p.tap('.pcap, [data-new-work]'); await wait(250); await p.fill('[data-capture] textarea', text); await p.tap('[data-cap-talk]') } else { await p.keyboard.press('Meta+n'); await p.waitForSelector('[data-capture]'); await p.keyboard.type(text); await p.keyboard.press('Meta+Enter') } await till(async () => { const i = await sid(p); return i && (await ses(i))?.state === 'done' }); return sid(p) }
// 노치가 있는 폰 — 시험 브라우저에는 안전영역이 없으니 높이를 넣고, 눈에 보이는 단추와 제목이 그 밑에 서는지 잰다
const notch = async (p) => { const st = await p.addStyleTag({ content: '.app.phone.phone { --sat:47px !important }' }); await wait(200); const r = await p.evaluate(() => [...document.querySelectorAll('button, h1, .th-t, .ttl, .pinq')].filter((e) => { const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; if (!b.width || !b.height || x < 0 || x > innerWidth || y < 0) return false; const h = document.elementFromPoint(x, y); return !!h && (e.contains(h) || h.contains(e)) && b.top < 47 }).map((e) => e.className || e.tagName)); await st.evaluate((e) => e.remove()); return r }
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth)

for (const phone of [false, true]) {
  const w = phone ? '폰' : '맥', p = phone ? await open(390, 844, true) : await open(1440, 900), hit = (s) => phone ? p.tap(s) : p.click(s), k = phone ? 'ph' : 'mac'
  console.log(`\n── ${w}`)
  const nt = []; if (phone) { ok('① 탭이 셋 — 오늘 · 모든 일 · 프로젝트', (await p.locator('.tabbar [data-tab]').allInnerTexts()).join('|') === '오늘|모든 일|프로젝트', await p.locator('.tabbar [data-tab]').allInnerTexts()); ok('① 적는 알약이 탭마다 있다', await (async () => { for (const t of ['all', 'proj', 'today']) { await p.tap(`[data-tab="${t}"]`); await wait(350); nt.push(...await notch(p)); if (!(await p.locator('.pcap').isVisible())) return false } return true })()); ok('⑦ 노치 밑에 제목과 단추가 안 들어간다 — 탭 셋', !nt.length, nt) }
  else { ok('① 왼쪽에 오늘 · 모든 일 · 관리자와 새로 적기', await p.locator('[data-nav="today"], [data-nav="all"], [data-nav="admin"], [data-new-work]').count() === 4); ok('① 켜면 오늘이 선다', (await p.locator('.pl-v button.on, .pl-v [aria-pressed="true"]').first().innerText()) === '오늘') }
  await shot(p, `${k}-1-오늘`)
  // ② ③
  const a = await talk(p, '사업_뉴스레터 2월호 주제 셋만 골라 줘', phone); let s = await ses(a)
  ok('② 프로젝트를 안 골라도 대화가 된다 · 프로젝트 없음', s?.loose === true && s.at === 'orch' && !s.task, s); ok('② todo.md 에는 안 적힌다', !root0().includes('2월호'))
  await p.waitForSelector('[data-guess]').catch(() => {}); ok('③ 첫 답 뒤에 어느 프로젝트인지 묻는다', (await p.locator('[data-guess]').innerText().catch(() => '')).includes('사업_뉴스레터')); await shot(p, `${k}-2-제안`)
  if (phone) ok('③ 제안의 단추가 44px 이상', await p.evaluate(() => [...document.querySelectorAll('[data-guess] button')].every((b) => b.getBoundingClientRect().height >= 44)))
  await hit('[data-guess-put]'); s = await till(async () => { const x = await ses(a); return x?.at === idn ? x : null }); ok('③ 넣기 — 대화가 그 프로젝트로 간다', !!s && !s.loose); ok('③ 보던 대화가 그대로 서 있다', await sid(p) === a)
  await hit('[data-guess-undo]'); ok('③ 되돌리기 — 다시 프로젝트 없음', !!(await till(async () => (await ses(a))?.at === 'orch')) && (await ses(a)).loose === true)
  const b = await talk(p, '애매 사업_뉴스레터 이야기', phone); await wait(700); ok('③ 확신이 모자라면 묻지 않는다', await p.locator('[data-guess]').count() === 0 && !(await ses(b)).guess)
  const c = await talk(p, '사업_뉴스레터 그냥 둘 것', phone); await p.waitForSelector('[data-guess-left]'); await hit('[data-guess-left]'); await wait(500); ok('③ 그냥 두기 — 사라지고 다시 안 묻는다', await p.locator('[data-guess]').count() === 0 && !(await ses(c)).guess && (await ses(c)).at === 'orch')
  // ④ 대화를 할 일로
  if (phone) { await p.tap('[data-th-more]'); await wait(350); await p.tap('.menu [data-th-keep], [data-th-keep]') } else await p.click('[data-th-keep]')
  await till(async () => (await ses(c))?.task); s = await ses(c); ok('④ 대화를 할 일로 남긴다 — 볼트 맨 위 todo.md 에 번호와 함께', !!s.task && root0().includes(s.task), root0())
  const name = `에어컨 청소 예약 ${k}`; if (phone) { await p.tap('.pcap, [data-new-work]'); await wait(250); await p.fill('[data-capture] textarea', name); await p.tap('[data-cap-add]') } else { await p.keyboard.press('Meta+k'); await p.waitForSelector('[data-capture]'); await p.keyboard.type(name); await p.keyboard.press('Enter') }
  ok('④ 담기 — 프로젝트 없이 한 줄', !!(await till(() => root0().includes(name)))); await hit('[data-toast-act]'); await p.waitForSelector('.composer .cin'); await wait(400)
  const before = (await all()).length; ok('④ 담기만 한 일에는 대화가 없다', !(await sid(p)))
  await p.fill('.composer .cin', '어디가 좋을까').catch(async () => { await hit('.composer .cin'); await p.keyboard.type('어디가 좋을까') }); await hit('.composer .sendb'); await till(async () => (await sid(p)) && (await ses(await sid(p)))?.state === 'done'); const d = await sid(p); s = await ses(d)
  ok('④ 말을 걸면 그 할 일의 대화가 하나 생긴다', (await all()).length === before + 1 && !!s?.task && s.loose === true, s); await shot(p, `${k}-3-할-일`)
  // ⑤ 쓰다 만 글 · 옮기기
  await hit('.composer .cin'); await p.keyboard.type('쓰다 만 글'); await wait(900); if (phone) { await p.evaluate(() => document.activeElement?.blur()); await wait(800) } /* 글을 치는 동안은 머리가 접혀 있다 */ await hit('[data-th-proj]'); await wait(350); await p.locator('.fp button, .menu button, [role="dialog"] button').filter({ hasText: '이사' }).first()[phone ? 'tap' : 'click'](); s = await till(async () => { const x = await ses(d); return x?.at === ida ? x : null })
  ok('⑤ 할 일을 옮기면 대화도 간다', !!s && inA().includes(name) && !root0().includes(name)); ok('⑤ 번호가 그대로다', !!s?.task && inA().includes(s.task)); await wait(500)
  const draft = () => p.locator('.composer .cin').evaluate((e) => e.value ?? e.innerText); ok('⑤ 쓰다 만 글이 따라온다', (await draft()).includes('쓰다 만 글'), await draft())
  await hit('.composer .sendb'); await till(() => rec(d).items.filter((i) => i.kind === 'result').length >= 2); const said = rec(d).items.filter((i) => i.kind === 'user').map((i) => i.text); ok('⑤ 옮긴 뒤에도 이어서 말한다 — 앞말이 그대로 있다', said.join('|') === '어디가 좋을까|쓰다 만 글', said)
  if (phone) { const n = await notch(p); ok('⑦ 노치 밑에 할 일 머리가 안 들어간다', !n.length, n); ok('⑦ 고정 질문이 머리를 안 덮는다', await p.evaluate(() => { const q = document.querySelector('.pinq'); return !q || q.getBoundingClientRect().top >= document.querySelector('.th.ph').getBoundingClientRect().bottom })) }
  await hit('[data-th-proj]'); await wait(350); await p.locator('.fp button, .menu button, [role="dialog"] button').filter({ hasText: '뉴스레터' }).first()[phone ? 'tap' : 'click'](); await wait(500); ok('⑤ 이미 프로젝트에 든 것은 한 번 더 묻는다', await p.getByText(/옮길까요/).count() > 0 && (await ses(d)).at === ida); await shot(p, `${k}-4-물음`); await p.keyboard.press('Escape'); await wait(400); ok('⑤ 그만두면 그대로다', (await ses(d)).at === ida)
  // ⑥
  await hit('[data-th-more]'); await wait(350); await hit('[data-th-fresh]'); await wait(900); ok('⑥ 새로 시작 — 빈 대화가 서고 앞 대화는 지난 대화로', (await sid(p)) !== d && !!(await ses(d)), await sid(p))
  if (!phone) { await p.click('[data-th-past]'); await wait(350); ok('⑥ 지난 대화를 연다', await p.locator('.menu button, .menu [role="menuitem"]').count() > 0); await p.keyboard.press('Escape') }
  ok(`⑦ ${w} 옆으로 안 넘친다`, await wide(p) <= 0); await shot(p, `${k}-5-새로-시작`)
  if (phone) {
    ok('⑦ 머리의 누를 것이 44px 이상(체크 상자는 둘레까지)', await p.evaluate(() => [...document.querySelectorAll('.th.ph .ib, .th.ph [data-th-more], .th.ph [data-th-back]')].every((b) => b.getBoundingClientRect().height >= 44)), await p.evaluate(() => [...document.querySelectorAll('.th.ph button')].map((b) => [b.className, Math.round(b.getBoundingClientRect().height)])))
    await p.tap('[data-th-back]'); await wait(500); ok('⑦ ‹ 로 보던 목록', await p.locator('.tabbar').isVisible())
    await p.tap('[data-tab="all"]'); await wait(500); await p.evaluate(() => { for (const e of document.querySelectorAll('.planner *')) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 10) e.scrollTop = 1e6 }); await wait(300)
    const gap = await p.evaluate(() => { const c = document.querySelector('.pcap').getBoundingClientRect().top, l = [...document.querySelectorAll('.planner .pt-row, .planner .pl-row, .planner .wr, .planner .pl-gh')].filter((e) => e.getBoundingClientRect().height).pop(); return c - l.getBoundingClientRect().bottom }); ok('⑦ 목록 끝이 적는 알약에 안 가린다', gap >= 0, gap); ok('⑦ 모든 일도 옆으로 안 넘친다', await wide(p) <= 0)
  }
  await p.context().close()
}
// ① 관리자 — 자동으로 돈 것과 사람의 대화가 섞이지 않는다
{ const p = await open(1440, 900); await p.click('[data-nav="admin"]'); await p.waitForSelector('[data-admin]'); await wait(400); const t = await p.locator('[data-admin]').innerText(); ok('① 관리자 안에 사람의 대화가 안 섞인다', !t.includes('2월호') && !t.includes('에어컨'), t.slice(0, 300)); ok('① 관리자에서 상황판 · 루틴 · 알림 · 설정을 연다', await p.locator('[data-ad="board"], [data-ad="routines"], [data-ad="notify"], [data-ad="settings"]').count() === 4); await shot(p, 'mac-6-관리자'); await p.context().close() }
// ⑦ 중간 폭
for (const w of [1100, 900]) { const p = await open(w, 800); await p.locator('.pl-row .b').filter({ hasText: '부모님 선물' }).first().click(); await p.waitForSelector('.th'); await wait(400); const r = await p.evaluate(() => { const e = document.querySelector('.th-t').getBoundingClientRect(); return [Math.round(e.top), Math.round(e.height)] }); ok(`⑦ ${w} — 할 일 머리가 잘리지 않는다`, r[0] >= 6, r)
  await p.fill('.composer .cin', '무엇이 좋을까').catch(async () => { await p.click('.composer .cin'); await p.keyboard.type('무엇이 좋을까') }); await p.click('.composer .sendb'); await p.waitForSelector('.umsg'); await wait(600); const g = await p.evaluate(() => document.querySelector('.umsg').getBoundingClientRect().top - document.querySelector('.th').getBoundingClientRect().bottom); ok(`⑦ ${w} — 첫 말풍선이 머리에 안 가린다`, g >= 0, g); ok(`⑦ ${w} 옆으로 안 넘친다`, await wide(p) <= 0); await p.context().close() }
// ⑧ 끝난 답을 열지 않고 읽음으로 — 옛 초록 띠의 [✓] 가 «확인할 것» 머리로 왔다
for (const phone of [false, true]) { const w = phone ? '폰' : '맥', n = await api(`/bots/${ida}/sessions`, { name: `읽음 시험 ${w}` }); await api(`/sessions/${n.id}/send`, { text: '안녕' }); await till(async () => (await ses(n.id))?.lastReplyAt && (await ses(n.id)).state === 'done')
  const p = phone ? await open(390, 844, true) : await open(1440, 900), g = '[data-g="w-check"]', r = `${g} [data-sid="${n.id}"]`; const up = !!(await p.waitForSelector(r).catch(() => null)), at = await sid(p), h = (await p.locator(`${g} [data-read-all]`).boundingBox())?.height; await p.locator(`${g} [data-read-all]`)[phone ? 'tap' : 'click']()
  const down = await till(async () => !(await p.$(r))), x = await ses(n.id); ok(`⑧ ${w} 모두 읽음 — 열지 않고 내려간다`, up && down && x.readAt >= x.lastReplyAt && (await sid(p)) === at, { up, down, at }); if (phone) ok('⑧ 누를 자리 44px', h >= 44, h); await p.context().close() }
ok('페이지 오류 0', !errs.length, errs.slice(0, 4)); await br.close(); host.kill(); console.log(bad ? `\n❌ ${bad}건` : '\n✅ 모두 통과'); process.exit(bad ? 1 : 0)
