// VD · 보고 있는 문서가 채팅에 저절로 따라붙는다 (2026-12-27 Dave: «지금 보고 있는 문서를 자동 인용할 수 있는 좋은 UX/UI» · 카드 «저절로 따라온다»)
// 맥: 저절로 선 안내문은 안 붙는다 → 굴리면 붙는다 → 절이 따라 바뀐다 → 보낸 글의 꼬리 → 고른 글 → 보낸 말의 단추로 그 줄 → ✕ · /명령 · 대기 줄 고치기 · 멈춘 말 고치기 · 원문 · PDF · 문서 칸 닫기
// 폰: 채팅으로 넘어가도 따라온다 → «이 문서로 말하기» · «고른 글로 말하기» → 손가락 크기 · 가로 넘침. 맥 세 갈래와 폰은 서로 다른 세션이라 동시에 돈다. 실패면 exit 1.
// 고치기 전 판에서는 칩(`.cref`)이 없어 첫 줄부터 빨개진다. 캡처: CITE_SHOTS=<폴더> · 밝은 화면은 CITE_THEME=light
import { phoneTab } from './fixtures/phone.mjs'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => realpathSync(mkdtempSync(join(tmpdir(), n))), root = tmp('fb-vault-'), data = tmp('fb-data-'), fbHome = tmp('fb-home-'), claudeCfg = tmp('fb-claude-')
const shots = process.env.CITE_SHOTS; if (shots) mkdirSync(shots, { recursive: true })
const rel = '3. Area/강의_겨울특강', abs = join(root, rel)
for (const d of ['1. Inbox', '2. Projects', rel, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(abs, 'CLAUDE.md'), '# x\n')
const plan = ['# 겨울특강 강의계획', '', '직장인 24명이 네 번 만나, 자기 업무 하나를 AI 로 바꿔 보는 특강이다.', '']
for (const [n, t] of [[1, '일 고르기'], [2, '실습'], [3, '고치기'], [4, '발표']]) { plan.push(`## ${n}주차 — ${t}`, ''); for (let i = 1; i <= 14; i++) plan.push(`${n}주차 ${i}번째 이야기 — 고른 일을 프롬프트로 옮긴다.`, '') }
writeFileSync(join(abs, 'readme.md'), plan.join('\n').replace('강의계획', '안내문')); writeFileSync(join(abs, '강의계획.md'), plan.join('\n'))
writeFileSync(join(abs, '설정.yml'), Array.from({ length: 80 }, (_, i) => `키${i + 1}: 값`).join('\n')); writeFileSync(join(abs, '견적서.pdf'), '%PDF-1.4\n%%EOF\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = Number(process.env.CITE_PORT || 7551), base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json()
for (let i = 0; i < 80; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(120) } }
const bot = await api('/bots/start', { rel })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
let bad = 0, good = 0
const must = (c, m) => { if (!c) throw new Error(m) }
const check = async (name, f) => { try { await f(); good++; console.log('  ✓', name) } catch (e) { bad++; console.log('  ✗', name, '\n    ', String(e.message).slice(0, 600)) } }
const until = async (f, m, ms = 6000) => { const t = Date.now(); let last; while (Date.now() - t < ms) { last = await f(); if (last) return last; await wait(60) } throw new Error(m) }

const kit = (pg, sid) => {
  const chip = () => pg.evaluate(() => { const c = document.querySelector('.composer .cref'); return c ? { n: c.querySelector('b').textContent, t: c.querySelector('span').textContent, sel: c.classList.contains('sel') } : null })
  const users = async () => (await api(`/sessions/${sid}/chat`)).items.filter((x) => x.kind === 'user').map((x) => x.text)
  const idle = () => until(async () => { const c = await api(`/sessions/${sid}/chat`); return c.info.state !== 'running' && c.items.at(-1)?.kind !== 'user' }, '턴이 안 끝난다', 10000)
  const say = async (t) => { const n = (await users()).length; await pg.click('.composer .cin'); await pg.keyboard.type(t); await pg.click('.composer .sendb'); const l = await until(async () => { const u = await users(); return u.length > n && u }, `«${t}» 가 안 갔다`); return l.at(-1) }
  /** 편집기에서 «이 글» 을 마우스로 끌어 고른다 */
  const pick = async (s) => {
    const p = await pg.evaluate((x) => { const v = window.__fbEditor, i = v.state.doc.toString().indexOf(x); v.scrollDOM.scrollTop = v.lineBlockAt(i).top - 200; return i }, s); await wait(200)
    const r = await pg.evaluate(([i, n]) => { const v = window.__fbEditor, a = v.coordsAtPos(i), b = v.coordsAtPos(i + n); return { x1: a.left, y1: (a.top + a.bottom) / 2, x2: b.left, y2: (b.top + b.bottom) / 2 } }, [p, s.length])
    await pg.mouse.move(r.x1 + 1, r.y1); await pg.mouse.down(); await pg.mouse.move((r.x1 + r.x2) / 2, r.y2, { steps: 3 }); await pg.mouse.move(r.x2, r.y2, { steps: 3 }); await pg.mouse.up()
  }
  const toLine = (s) => pg.evaluate((x) => { const v = window.__fbEditor; v.scrollDOM.scrollTop = v.lineBlockAt(v.state.doc.toString().indexOf(x)).top }, s)
  const shot = async (n) => { if (shots) { await wait(250); await pg.screenshot({ path: join(shots, `${n}.png`) }) } }
  return { chip, users, idle, say, pick, toLine, shot }
}
const SEE = '보고 있는 문서 (참고만 — 물음과 상관없으면 무시해):', PLAN = join(abs, '강의계획.md')
const SENT = '2주차 3번째 이야기 — 고른 일을 프롬프트로 옮긴다.'

async function desk(name) {
  const x = await api(`/bots/${bot.id}/sessions`, { name })
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } }); pg.setDefaultTimeout(6000); const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', t) }, process.env.CITE_THEME || 'dark')
  await pg.goto(`${base}/#bot=${bot.id}&s=${x.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await pg.waitForSelector('.mded .cm-content', { timeout: 15000 })
  const k = kit(pg, x.id), open = async (n) => { await until(() => pg.evaluate((x) => { const e = [...document.querySelectorAll('.trow')].find((e) => e.textContent.trim().startsWith(x)); e?.click(); return !!e }, n), `파일 목록에 «${n}» 이 없다`); await until(() => pg.evaluate((x) => document.querySelector('.col.doc .tab.on')?.textContent.includes(x), n.split('.')[0]), `«${n}» 탭이 안 열린다`) }
  const plan1 = async () => { await open('강의계획.md'); await until(async () => (await k.chip())?.n === '강의계획.md', '강의계획이 안 선다') }
  const clean = () => check(`${name} · 화면 오류 없음`, async () => must(!errs.length, errs.join(' / '))).then(() => pg.close())
  return { pg, k, open, plan1, clean, sid: x.id }
}
async function mac() {
  const { pg, k, plan1, clean } = await desk('맥')
  await check('맥 · 폴더를 열 때 저절로 선 안내문은 안 붙고, 굴리면 붙는다', async () => {
    await wait(500); must(!(await k.chip()), '만지지도 않은 안내문이 붙었다 ' + JSON.stringify(await k.chip()))
    const b = await pg.locator('.mded .cm-scroller').boundingBox(); await pg.mouse.move(b.x + 200, b.y + 200); await pg.mouse.wheel(0, 60)
    await until(async () => (await k.chip())?.n === 'readme.md', '굴려도 안 붙는다')
  })
  await check('맥 · 연 문서의 이름과 지금 보는 절이 서고, 굴리면 절이 따라 바뀐다', async () => {
    await plan1(); await until(async () => { const c = await k.chip(); return c?.n === '강의계획.md' && c.t === '1주차 — 일 고르기' }, '처음 자리의 절이 아니다 ' + JSON.stringify(await k.chip()))
    await k.shot('01-맥-보는-중'); await k.toLine('## 3주차'); await until(async () => (await k.chip())?.t === '3주차 — 고치기', '굴려도 절이 그대로다')
  })
  await check('맥 · 보내면 경로와 보이던 줄만 간다 · 말풍선에는 꼬리 대신 문서 단추', async () => {
    const seen = await pg.evaluate(() => { const b = document.querySelector('.mded .cm-scroller').getBoundingClientRect(), v = window.__fbEditor; return [...document.querySelectorAll('.mded .cm-line')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > b.top + 2 && r.top < b.bottom - 2 }).map((e) => v.state.doc.lineAt(v.posAtDOM(e)).number) })
    const t = await k.say('이 주차를 요약해 줘')
    must(t.startsWith(`이 주차를 요약해 줘\n\n${SEE}\n- ${PLAN}\n- 보던 자리: 3주차 — 고치기 (`) && /\((\d+)–(\d+)번째 줄\)$/.test(t) && !t.includes('이야기'), '보낸 글 ' + JSON.stringify(t))
    const [, a, z] = /\((\d+)–(\d+)/.exec(t); must(Math.abs(a - seen[0]) <= 1 && Math.abs(z - seen.at(-1)) <= 1, `화면에 보이던 줄은 ${seen[0]}–${seen.at(-1)} 인데 ${a}–${z} 로 갔다`)
    const u = await until(() => pg.evaluate(() => { const w = [...document.querySelectorAll('.uw')].pop(); return w?.querySelector('.cited') && { b: w.querySelector('.umsg').textContent, c: w.querySelector('.cited').textContent } }), '보낸 말 아래에 문서가 없다')
    must(u.b.trim() === '이 주차를 요약해 줘' && u.c.trim() === '강의계획.md · 3주차 — 고치기', '말풍선 ' + JSON.stringify(u)); must((await k.chip())?.n === '강의계획.md', '보낸 뒤 문서가 사라졌다'); await k.idle()
  })
  await check('맥 · 글을 고르면 그 글로 바뀌고, 입력칸을 눌러도 남고, 보내면 글자 그대로 가고 풀린다', async () => {
    await k.pick(SENT); await until(async () => { const c = await k.chip(); return c?.sel && c.t === `«${SENT}»` }, '고른 글이 안 선다'); await pg.click('.composer .cin'); must((await k.chip())?.sel, '입력칸을 누르니 풀렸다'); await until(() => pg.evaluate((s) => !!document.querySelector('.col.doc.picked') && [...(CSS.highlights.get('fb-picked') ?? [])].map(String).join('') === s, SENT), '문서에 고른 자리가 안 남는다'); await k.shot('02-맥-글-고름')
    const n = plan.indexOf(SENT) + 1, t = await k.say('더 쉽게 고쳐 줘')
    must(t === `더 쉽게 고쳐 줘\n\n문서에서 고른 글 (이 글을 두고 하는 말이야):\n- ${PLAN}\n- 고른 자리: 2주차 — 실습 (${n}번째 줄)\n> ${SENT}`, '보낸 글 ' + JSON.stringify(t))
    await until(async () => { const c = await k.chip(); return c && !c.sel }, '보낸 뒤에도 고른 글이 남았다'); await until(() => pg.evaluate((s) => [...document.querySelectorAll('.uw')].pop()?.querySelector('blockquote')?.textContent === s, SENT), '보낸 말에 인용이 없다'); await k.idle(); await k.shot('03-맥-보낸-뒤')
  })
  await check('맥 · 보낸 말의 문서 단추를 누르면 그 줄로 간다', async () => {
    await k.toLine('# 겨울특강'); await wait(200); await pg.evaluate(() => [...document.querySelectorAll('.uw .cited button')].pop().click())
    await until(() => pg.evaluate((s) => { const l = [...document.querySelectorAll('.mded .cm-line')].find((e) => e.textContent === s), b = document.querySelector('.mded .cm-scroller').getBoundingClientRect(); const r = l?.getBoundingClientRect(); return r && r.top > b.top && r.bottom < b.bottom }, SENT), '그 줄이 화면에 없다')
  })
  await check('맥 · /명령을 치는 동안은 안 붙는다', async () => { await pg.click('.composer .cin'); await pg.keyboard.type('/compact'); await until(async () => !(await k.chip()), '명령에도 붙어 있다'); for (let i = 0; i < 8; i++) await pg.keyboard.press('Backspace'); await until(async () => k.chip(), '지웠는데 안 돌아온다') })
  await check('맥 · ✕ 로 떼면 이 대화에서 다시 안 서고, 글을 고르면 다시 선다', async () => {
    await until(async () => { const c = await k.chip(); return c && !c.sel }, '문서 칩이 없다'); await pg.click('.composer .cref .x'); await until(async () => !(await k.chip()), '✕ 로 안 떼진다'); await k.toLine('## 4주차'); await wait(300); must(!(await k.chip()), '굴리니 다시 섰다')
    must((await k.say('문서 없이 묻기')) === '문서 없이 묻기', '뗐는데 꼬리가 갔다'); await k.idle(); await k.pick(SENT); await until(async () => (await k.chip())?.sel, '골라도 안 선다'); await pg.click('.composer .cref .x'); await until(async () => !(await k.chip()), '고른 글이 안 떼진다')
  })
  await clean()
}
async function wait1() {
  const { pg, k, plan1, clean, sid } = await desk('맥 대기')
  await check('맥 · 대기 줄에는 내 말만 보이고, 고쳐도 문서가 함께 간다', async () => {
    await plan1(); await k.say('느린일'); await pg.click('.composer .cin'); await pg.keyboard.type('기다리는 말'); await pg.click('.composer .sendb')
    const q = await until(() => pg.evaluate(() => { const e = document.querySelector('.queue'); return e && { t: e.querySelector('.tx')?.textContent, w: e.querySelector('.qwho')?.textContent } }), '대기 줄이 없다'); must(q.t === '기다리는 말' && /강의계획\.md/.test(q.w ?? ''), '대기 줄 ' + JSON.stringify(q))
    await pg.click('.queue .tx'); await pg.fill('.queue .qin', '고친 말'); await pg.click('.queue .btn.primary')
    const t = await until(async () => (await k.users()).find((x) => x.startsWith('고친 말')), '고친 말이 안 갔다', 9000); must(t.includes(SEE) && t.includes(PLAN), '고치니 문서가 떨어졌다 ' + JSON.stringify(t)); await k.idle()
  })
  await check('맥 · 멈춘 말을 고치면 입력칸에는 내 말만, 문서는 그때 것으로 다시 간다', async () => {
    await k.pick(SENT); await until(async () => (await k.chip())?.sel, '고른 글이 안 선다'); await k.say('느린일 길게'); await wait(300); await pg.click('.composer .cin'); await pg.keyboard.press('Escape'); await pg.click('.stopln button:has-text("프롬프트 고치기")', { timeout: 8000 })
    await until(async () => (await k.chip())?.sel, '고칠 때 그때의 고른 글이 안 선다'); const v = await pg.evaluate(() => document.querySelector('.composer .cin').dataset.value ?? ''); must(v.trim() === '느린일 길게', '입력칸 ' + JSON.stringify(v))
    await pg.click('.composer .cin'); await pg.keyboard.press('End'); await pg.keyboard.type(' 말고 요약'); await pg.click('.composer .sendb')
    const t = await until(async () => (await k.users()).find((x) => x.includes('말고 요약')), '고친 말이 안 갔다', 9000); must(t.split('문서에서 고른 글').length === 2 && t.endsWith(`> ${SENT}`), '고쳐 보낸 글 ' + JSON.stringify(t))
    await api(`/sessions/${sid}/interrupt`, { by: 'human' }); await k.idle()
  })
  await clean()
}
async function plain() {
  const { pg, k, open, clean } = await desk('맥 원문')
  await check('맥 · 원문 파일은 고른 줄까지, PDF 는 이름만', async () => {
    await open('설정.yml'); await until(async () => (await k.chip())?.n === '설정.yml', '원문이 안 선다')
    await pg.waitForSelector('.dbody.edit textarea')   // 이름표가 글 칸보다 먼저 선다 — 바쁜 맥에서는 그 사이에 짚어 빨갰다
    await pg.evaluate(() => { const t = document.querySelector('.dbody.edit textarea'); t.focus(); const i = t.value.indexOf('키5:'); t.setSelectionRange(i, t.value.indexOf('\n키7:')) }); await until(async () => (await k.chip())?.sel, '원문에서 고른 글이 안 선다')
    must((await k.say('이 설정 뭐야')).endsWith('- 고른 자리: (5–6번째 줄)\n> 키5: 값\n> 키6: 값'), '원문 인용 ' + JSON.stringify((await k.users()).at(-1))); await k.idle()
    await open('견적서.pdf'); await until(async () => (await k.chip())?.n === '견적서.pdf', 'PDF 가 안 선다'); must((await k.say('이거 얼마야')) === `이거 얼마야\n\n${SEE}\n- ${join(abs, '견적서.pdf')}`, 'PDF 꼬리'); await k.idle()
  })
  await check('맥 · 문서 칸을 닫으면 사라진다', async () => { await pg.keyboard.press('Meta+Shift+D'); await until(async () => !(await pg.$('.col.doc')), '문서 칸이 안 닫힌다'); must(!(await k.chip()), '닫았는데 붙어 있다'); })
  await clean()
}

async function phone() {
  const s2 = await api(`/bots/${bot.id}/sessions`, { name: '폰' })
  const pg = await br.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); pg.setDefaultTimeout(6000); const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', t) }, process.env.CITE_THEME || 'dark')
  await pg.goto(`${base}/#bot=${bot.id}&s=${s2.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); const k = kit(pg, s2.id)
  const go = async (t) => { await pg.evaluate(() => document.activeElement?.blur()); if (t !== 'chat') { await phoneTab(pg, bot.id, 'files'); if (t === 'doc') await pg.evaluate(() => [...document.querySelectorAll('.trow')].find((e) => e.textContent.trim().startsWith('강의계획.md'))?.click()); return } await phoneTab(pg, bot.id, 'todo'); await pg.click(`.panel [data-sid="${s2.id}"]`) }, lay = () => pg.evaluate(() => { const c = document.querySelector('.composer .cref'), x = c?.querySelector('.x').getBoundingClientRect(), i = document.querySelector('.composer .cin').getBoundingClientRect(); return { h: c?.getBoundingClientRect().height, b: c?.getBoundingClientRect().bottom, x: x?.width, xh: x?.height, in: i.top, sw: document.documentElement.scrollWidth } })
  await check('폰 · 본 문서가 채팅으로 따라온다 · 손가락 크기 · 입력칸과 안 겹친다', async () => {
    must(!(await k.chip()), '문서를 안 열었는데 붙었다'); await go('files'); await until(() => pg.evaluate(() => { const e = [...document.querySelectorAll('.trow')].find((e) => e.textContent.trim().startsWith('강의계획.md')); e?.click(); return !!e }), '파일 목록에 문서가 없다'); await pg.waitForSelector('.dfoot .talk'); must((await pg.textContent('.talk')) === '이 문서로 말하기', '단추 글'); await k.shot('04-폰-문서')
    await until(() => pg.evaluate(() => !!document.querySelector('.mded .cm-line')), '문서가 안 뜬다'); await k.toLine('## 2주차'); await wait(300); await go('chat'); await until(async () => { const c = await k.chip(); return c?.n === '강의계획.md' && c.t === '2주차 — 실습' }, '안 따라왔다 ' + JSON.stringify(await k.chip()))
    const l = await lay(); must(l.h >= 32 && l.x >= 32 && l.xh >= 32 && l.b <= l.in + 1 && l.sw <= 390, '모양 ' + JSON.stringify(l)); must((await k.say('요약해 줘')).includes(SEE), '참고 꼬리가 없다'); await k.idle(); await k.shot('05-폰-채팅')
  })
  await check('폰 · «이 문서로 말하기» 는 이 문서 이야기로 간다', async () => {
    await pg.click('.composer .cref .x'); await until(async () => !(await k.chip()), '✕'); await go('doc'); await pg.click('.dfoot .talk'); await until(() => pg.evaluate(() => { const c = document.querySelector('.composer .cref'); return c && c.getBoundingClientRect().left >= 0 }), '채팅에 안 섰다'); must(!(await pg.$('.achip')), '첨부로도 붙었다')
    must((await k.say('뭐가 빠졌어?')).includes('보고 있는 문서 (이 문서를 두고 하는 말이야):'), '꼬리 ' + JSON.stringify((await k.users()).at(-1))); await k.idle()
  })
  await check('폰 · 글을 고르면 «고른 글로 말하기» · 그 글이 간다 · 긴 말을 써도 칩이 제자리', async () => {
    await go('doc'); await pg.waitForSelector('.mded .cm-line'); await wait(300); await pg.evaluate((s) => { const v = window.__fbEditor, i = v.state.doc.toString().indexOf(s); v.dispatch({ selection: { anchor: i, head: i + s.length }, scrollIntoView: true }) }, SENT)
    await until(async () => (await pg.textContent('.talk')) === '고른 글로 말하기', '단추 글이 그대로다'); await pg.click('.dfoot .talk'); await until(async () => (await k.chip())?.sel, '고른 글이 안 섰다'); await k.shot('06-폰-고른-글')
    await pg.click('.composer .cin'); await pg.keyboard.type('이 문장을 처음 듣는 사람도 알 수 있게 아주 쉬운 말로 다시 써 줘'); await wait(200); const l = await lay(); must(l.b <= l.in + 1 && l.sw <= 390, '긴 말일 때 겹친다 ' + JSON.stringify(l)); await k.shot('07-폰-긴-말')
    await pg.click('.composer .sendb'); await until(async () => (await k.users()).at(-1).endsWith(`> ${SENT}`), '고른 글이 안 갔다'); await k.idle(); await until(() => pg.evaluate((x) => [...document.querySelectorAll('.uw')].pop()?.textContent.includes(x), SENT), '보낸 말이 안 섰다'); await wait(1200)
    const end = await pg.evaluate(() => { const c = [...document.querySelectorAll('.uw .cited')].pop().getBoundingClientRect(), i = document.querySelector('.composer').getBoundingClientRect(), s = document.querySelector('.chat-scroll'); return { c: c.bottom, i: i.top, left: s.scrollHeight - s.clientHeight - s.scrollTop } }); must(end.c <= end.i && end.left < 3, '보낸 말을 따라 내려가지 않는다 ' + JSON.stringify(end)); await k.shot('08-폰-보낸-뒤')
  })
  await check('폰 · 화면 오류 없음', async () => must(!errs.length, errs.join(' / ')))
  await pg.close()
}
try { await Promise.all([mac(), wait1(), plain(), phone()]) } catch (e) { bad++; console.error('ERR', e) } finally { await br.close(); host.kill() }
console.log(`보고 있는 문서 — ${good} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0)
