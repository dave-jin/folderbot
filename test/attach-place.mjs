// AP2 · 첨부가 섞이지 않고 제자리에 선다 (2027-01-01 Dave: «클립보드를 연속으로 붙여넣을때 이전 클립보드가 교체되거나 위치를 제대로 올리지 못하는 등»
//       · 참고 Orca «Location aware — drop in specific location»)
// ① 같은 분에 두 장 연달아 붙이기 — 칩 둘 · 그림 둘이 서로 다르고, 보낸 말에 두 파일이 순서대로 간다
// ② 글 가운데 커서에 붙이면 그 자리에 선다(끝이 아니라) · 이어 친 글이 칩 바로 뒤에 들어간다
// ③ 이름이 같은 파일 둘을 놓아도 둘 다 남는다
// ④ 글 속 특정 자리에 끌어 놓기 — 끄는 동안 놓일 자리에 커서가 서고, 놓으면 그 자리에 칩
// ⑤ 칩 바로 뒤에 조사·쉼표를 붙여 써도 첨부가 안 빠진다
// ⑥ 위 썸네일 줄 — #1 #2 · ✕ 로 빼면 글 속 칩도 빠지고 번호가 당겨진다
// ⑦ 새로고침해도 썸네일이 깨지지 않는다 · 올리던 중에 새로고침하면 반쪽 첨부가 남아 보내기를 막지 않는다
// ⑧ 하나가 실패해도 나머지는 붙는다
// ⑨ 폰(390) — 연달아 붙인 두 장이 따로 서고 번호가 붙고 둘 다 간다
// ⑪ 올리는 동안 다른 세션에 다녀와도 첨부가 살아 있다 · 고른 글 위에 붙이면 갈아 끼운다 · 라이트 테마 캡처
// ⑩ 문서 편집기 — 두 번째 그림이 먼저 올라가도 자리가 안 바뀐다
// 고치기 전 판(origin/main 6570bca)에서는 ⑦의 일부를 뺀 나머지가 빨갛다. 실패면 exit 1. `SHOT=<폴더>` 를 주면 캡처를 남긴다.
import { existsSync as __ex, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PNG } from 'pngjs'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (__ex('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const SHOT = process.env.SHOT; if (SHOT) mkdirSync(SHOT, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n'); writeFileSync(join(root, '3. Area/제품_Rondo/그림글.md'), '첫 줄\n')
/** 색이 다른 그림 — 섞였는지 바이트로 가린다 */
const png = (r, g, b) => { const p = new PNG({ width: 120, height: 90 }); for (let y = 0; y < 90; y++) for (let x = 0; x < 120; x++) { const i = (y * 120 + x) * 4, k = (x - 60) ** 2 + (y - 40) ** 2 < 500; p.data.set(k ? [255, 240, 190, 255] : [Math.round(r * (1 - y / 180)), Math.round(g * (1 - y / 180)), Math.round(b * (1 - y / 180)), 255], i) } return PNG.sync.write(p) }
const PIC = { red: png(230, 90, 60), blue: png(60, 80, 220), green: png(40, 170, 110) }
const sha = (b) => createHash('sha1').update(b).digest('hex').slice(0, 8)
const who = (abs) => { try { const h = sha(readFileSync(abs)); return Object.keys(PIC).find((k) => sha(PIC[k]) === h) ?? '?' } catch { return '없음' } }
const B64 = Object.fromEntries(Object.entries(PIC).map(([k, v]) => [k, v.toString('base64')]))
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = Number(process.env.PORT_AP ?? 7571), base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await f().catch(() => null); if (v) return v; await wait(150) } return null }
const out = {}
const step = async (k, f) => { try { out[k] = await f() } catch (e) { out[k] = { ok: false, err: String(e).slice(0, 300) } } }
/** 새 세션을 열고 입력칸을 기다린다 */
const open = async (pg, name) => { const s = await api(`/bots/${bot.id}/sessions`, { name }); await pg.goto(base + `/#bot=${bot.id}&s=${s.id}`); await pg.reload(); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(500); return s.id }
const paste = (pg, pic, name = 'image.png') => pg.evaluate(({ b, name }) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); const d = new DataTransfer(); d.items.add(new File([u], name, { type: 'image/png' })); (document.querySelector('.composer .cin')).dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, { b: B64[pic], name })
/** 글 속 `말` 의 앞(또는 뒤) 화면 좌표 */
const spot = (pg, word, after) => pg.evaluate(({ word, after }) => { const c = document.querySelector('.composer .cin'); const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.textContent.indexOf(word); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + word.length); const b = r.getBoundingClientRect(); return { x: after ? b.right : b.left, y: b.top + b.height / 2 } } return null }, { word, after })
const drag = (pg, type, at, files) => pg.evaluate(({ type, at, files }) => { const d = new DataTransfer(); for (const f of files) d.items.add(new File([Uint8Array.from(atob(f.b), (c) => c.charCodeAt(0))], f.name, { type: f.type ?? 'image/png' })); const t = document.elementFromPoint(at.x, at.y) ?? document.querySelector('.composer .cin'); t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: d })) }, { type, at, files })
const look = (pg) => pg.evaluate(() => { const c = document.querySelector('.composer .cin'); return { val: c.dataset.value ?? '', chips: [...c.querySelectorAll('[data-chip]')].map((x) => ({ n: x.dataset.chip, busy: x.dataset.busy === '1', th: x.querySelector('img.ith')?.getAttribute('src') ?? '', t: x.querySelector('.nm')?.textContent })), thumbs: [...document.querySelectorAll('.composer .athumbs .ath')].map((x) => ({ no: x.querySelector('.no')?.textContent, ok: !!x.querySelector('img')?.naturalWidth })) } })
const settled = (pg, n) => until(async () => { const l = await look(pg); return l.chips.length === n && l.chips.every((c) => !c.busy) ? l : null }, 30)
const sentOf = async (sid) => { const t = await until(async () => (await api(`/sessions/${sid}/chat`)).items.filter((x) => x.kind === 'user').pop()?.text, 40); const files = (t ?? '').split('첨부 파일 (읽어서 참고해):\n')[1]?.split('\n').map((l) => /^- (\/.+?\.\w+)(?: \(.*\))?$/.exec(l)?.[1]).filter(Boolean) ?? []; return { t, who: files.map(who) } }
const shot = async (pg, n, full) => { if (!SHOT) return; const c = full ? null : await pg.$('.composer'); const b = c ? await c.boundingBox() : null; const vp = pg.viewportSize(); await pg.screenshot({ path: join(SHOT, n + '.png'), ...(b ? { clip: { x: Math.max(0, b.x - 24), y: Math.max(0, b.y - 40), width: Math.min(vp.width - Math.max(0, b.x - 24), b.width + 48), height: Math.min(vp.height - Math.max(0, b.y - 40), b.height + 70) } } : {}) }) }
try {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 })
  const pg = await ctx.newPage(); await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark') })
  /** 올리기를 늦춘다 — 실제 사람 손은 첫 장이 다 올라가기 전에 둘째 장을 붙인다 */
  let slow = () => 0, bad = () => false; await ctx.route('**/upload', async (r) => { const b = r.request().postDataJSON(); await wait(slow(b)); if (bad(b)) return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"시험 실패"}' }); return r.continue() })
  await step('1 연달아 붙이기', async () => {
    slow = () => 500; const sid = await open(pg, '연달아'); await pg.click('.composer .cin'); await pg.keyboard.type('둘을 비교해 줘 '); await paste(pg, 'red'); await wait(120); await paste(pg, 'blue')
    const mid = await look(pg); const l = await settled(pg, 2) ?? await look(pg); await shot(pg, '1_연달아')
    await pg.click('.composer .sendb'); const s = await sentOf(sid); await wait(600); await shot(pg, '1_보낸-말', true)
    return { mid: mid.chips.length, chips: l.chips.map((c) => c.n), val: l.val, sent: s.who, text: s.t, ok: mid.chips.length === 2 && l.chips.length === 2 && l.chips[0].th !== l.chips[1].th && s.who.join() === 'red,blue' }
  })
  await step('2 커서 자리에 붙이기', async () => {
    slow = () => 300; await open(pg, '커서'); await pg.click('.composer .cin'); await pg.keyboard.type('앞글 뒷글'); for (let i = 0; i < 2; i++) await pg.keyboard.press('ArrowLeft')
    await paste(pg, 'red'); await wait(80); await pg.keyboard.type('가운데 '); const l = await settled(pg, 1) ?? await look(pg); await pg.keyboard.type('또 '); const v = (await look(pg)).val
    return { val: v, ok: /^앞글 @\S+ 가운데 또 뒷글$/.test(v) && l.chips.length === 1 }
  })
  await step('3 이름이 같은 파일 둘', async () => {
    slow = () => 300; const sid = await open(pg, '같은 이름'); const c = await (await pg.$('.chat-body')).boundingBox(), at = { x: c.x + 200, y: c.y + 120 }
    await drag(pg, 'drop', at, [{ name: 'photo.png', b: B64.red }]); await wait(60); await drag(pg, 'drop', at, [{ name: 'photo.png', b: B64.green }]); const l = await settled(pg, 2) ?? await look(pg)
    await pg.click('.composer .sendb'); const s = await sentOf(sid); return { chips: l.chips.map((x) => x.n), sent: s.who, text: s.t, ok: l.chips.length === 2 && s.who.join() === 'red,green' }
  })
  await step('4 글 속 자리에 끌어 놓기', async () => {
    slow = () => 200; await open(pg, '끌기'); await pg.click('.composer .cin'); await pg.keyboard.type('날씨 위젯을 새로 그려 줘.'); await pg.keyboard.press('Shift+Enter'); await pg.keyboard.type('낮에는 해돋이 를 쓰고,'); await pg.keyboard.press('Shift+Enter'); await pg.keyboard.type('밤에는 달빛 을 써 줘.')
    const at = await spot(pg, '해돋이', true), f = [{ name: '해돋이.png', b: B64.red }]; await drag(pg, 'dragenter', at, f); await wait(250); const at2 = await spot(pg, '해돋이', true); await drag(pg, 'dragover', at2, f); await wait(200)
    const car = await pg.evaluate(() => { const c = document.querySelector('.dropcaret'); if (!c || getComputedStyle(c).display === 'none') return null; const b = c.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, h: b.height } }); const tile = !!(await pg.$('.composer .adrop')); await shot(pg, '4_끄는-중')
    await drag(pg, 'drop', at2, f); await settled(pg, 1); const g = [{ name: '달빛.png', b: B64.blue }], at3 = await spot(pg, '달빛', true); await drag(pg, 'dragenter', at3, g); await wait(150); await drag(pg, 'dragover', await spot(pg, '달빛', true), g); await wait(150); await shot(pg, '4_둘째-끄는-중'); await drag(pg, 'drop', await spot(pg, '달빛', true), g)
    const l = await settled(pg, 2) ?? await look(pg); await wait(300); const left = await pg.evaluate(() => { const c = document.querySelector('.dropcaret'); return !!document.querySelector('.composer .adrop') || (!!c && getComputedStyle(c).display !== 'none') }); await shot(pg, '4_놓은-뒤')
    return { val: l.val, car, at: at2, tile, left, labels: l.chips.map((c) => c.t), thumbs: l.thumbs, ok: l.val === '날씨 위젯을 새로 그려 줘.\n낮에는 해돋이 @해돋이.png 를 쓰고,\n밤에는 달빛 @달빛.png 을 써 줘.' && !!car && Math.abs(car.x - at2.x) < 4 && Math.abs(car.y - at2.y) < 10 && tile && !left && l.chips.map((c) => c.t).join() === '이미지 #1,이미지 #2' && l.thumbs.map((t) => t.no).join() === '#1,#2' && l.thumbs.every((t) => t.ok) }
  })
  await step('6 썸네일 ✕ 로 빼기', async () => {
    await pg.click('.composer .athumbs .ath:nth-child(1) .x', { timeout: 2000 }); await wait(300); const l = await look(pg)
    return { val: l.val, labels: l.chips.map((c) => c.t), ok: l.chips.length === 1 && l.chips[0].n === '달빛.png' && l.chips[0].t === '이미지 #1' && !l.val.includes('해돋이.png') && l.thumbs.length === 1 && /낮에는 해돋이 를 쓰고/.test(l.val) }
  })
  await step('5 칩 뒤에 조사와 쉼표', async () => {
    slow = () => 0; const r = []; for (const [tail, nm] of [['를 봐 줘', '조사'], [', 그리고', '쉼표'], ['. 끝', '마침표']]) { await open(pg, nm); await pg.click('.composer .cin'); await paste(pg, 'red'); await settled(pg, 1); await pg.keyboard.press('Backspace'); await pg.keyboard.type(tail); await wait(350); r.push({ nm, ...(await look(pg)) }) }
    return { vals: r.map((x) => x.val), ok: r.every((x) => x.chips.length === 1) }
  })
  await step('7 새로고침', async () => {
    slow = () => 0; await open(pg, '새로고침'); await pg.click('.composer .cin'); await paste(pg, 'green'); await settled(pg, 1); await wait(1200); await pg.reload(); await pg.waitForSelector('.composer .cin .ichip'); await wait(900)
    const alive = await pg.evaluate(() => [...document.querySelectorAll('.composer .ichip img, .composer .athumbs img')].map((i) => i.naturalWidth > 0))
    slow = () => 60000; await open(pg, '반쪽'); await pg.click('.composer .cin'); await pg.keyboard.type('남을 글 '); await paste(pg, 'red'); await wait(700); await pg.reload(); await pg.waitForSelector('.composer .cin'); await wait(900); slow = () => 0
    const l = await look(pg), can = await pg.evaluate(() => !document.querySelector('.composer .sendb').disabled); return { alive, half: l.val, can, ok: alive.length > 0 && alive.every(Boolean) && l.chips.length === 0 && l.val.trim() === '남을 글' && can }
  })
  await step('11 대화를 오가도', async () => {
    slow = () => 1500; const other = (await api(`/bots/${bot.id}/sessions`, { name: '다른 곳' })).id, sid = await open(pg, '오가기'); await pg.click('.composer .cin'); await pg.keyboard.type('앞 지울말 뒤'); await pg.evaluate(() => { const n = document.querySelector('.composer .cin').firstChild, r = document.createRange(); r.setStart(n, 2); r.setEnd(n, 5); const s = getSelection(); s.removeAllRanges(); s.addRange(r) })
    await paste(pg, 'red'); await wait(500); await pg.evaluate((h) => { location.hash = h }, `bot=${bot.id}&s=${other}`); await wait(700); const there = await look(pg); await wait(1100); await pg.evaluate((h) => { location.hash = h }, `bot=${bot.id}&s=${sid}`); const l = await settled(pg, 1) ?? await look(pg); await wait(300)
    await pg.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await wait(200); await shot(pg, '11_라이트'); await pg.evaluate(() => { document.documentElement.dataset.theme = 'dark' }); await pg.click('.composer .sendb'); const s = await sentOf(sid)
    return { there: there.val, val: l.val, sent: s.who, ok: there.chips.length === 0 && /^앞 @\S+ 뒤$/.test(l.val) && s.who.join() === 'red' }
  })
  await step('8 하나 실패', async () => {
    slow = () => 50; bad = (b) => b.name.startsWith('b'); const sid = await open(pg, '실패'); await pg.click('.composer .cin'); await pg.keyboard.type('셋 '); const c = await (await pg.$('.chat-body')).boundingBox(); await drag(pg, 'drop', { x: c.x + 200, y: c.y + 100 }, [{ name: 'a.png', b: B64.red }, { name: 'b.png', b: B64.blue }, { name: 'c.png', b: B64.green }]); await wait(1500); bad = () => false
    const l = await look(pg); await pg.click('.composer .sendb'); const s = await sentOf(sid); return { chips: l.chips.map((x) => x.n), val: l.val, sent: s.who, ok: l.chips.map((x) => x.n).join() === 'a.png,c.png' && s.who.join() === 'red,green' }
  })
  await step('10 문서 편집기', async () => {
    const pic = (b) => Object.keys(B64).find((k) => B64[k] === b.data); slow = (b) => (pic(b) === 'red' ? 1500 : 100); await open(pg, '문서'); await pg.evaluate((id) => { location.hash = `bot=${id}&doc=${encodeURIComponent('그림글.md')}` }, bot.id)
    if (!(await until(() => pg.$('.doc .cm-content'), 20))) { const t = await until(() => pg.$('text=그림글.md')); await t?.click() } await pg.waitForSelector('.doc .cm-content', { timeout: 6000 })
    const put = (k) => pg.evaluate((b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'image.png', { type: 'image/png' })); document.querySelector('.doc .cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, B64[k])
    await pg.click('.doc .cm-content'); await pg.keyboard.press('Meta+ArrowDown'); await put('red'); await wait(100); await put('blue'); await wait(4200); const t = readFileSync(join(root, '3. Area/제품_Rondo/그림글.md'), 'utf8')
    const l = [...t.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => who(join(root, '3. Area/제품_Rondo', decodeURI(m[1])))); return { t, l, ok: l.join() === 'red,blue' }
  })
  await ctx.close()
  const pc = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), ph = await pc.newPage(); await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); if (!localStorage.getItem('fb:pjtab')) localStorage.setItem('fb:pjtab', 'files'); localStorage.setItem('fb:theme', 'dark') }); await pc.route('**/upload', async (r) => { await wait(400); return r.continue() })
  await step('9 폰', async () => {
    const sid = await open(ph, '폰'); await ph.tap('.composer .cin'); await ph.keyboard.type('둘 중 #2 가 나아'); await paste(ph, 'red'); await wait(80); await paste(ph, 'blue'); await until(() => ph.evaluate(() => { const a = document.querySelectorAll('.achips .achip'); return a.length === 2 && !document.querySelector('.achips .ring') }), 30); await shot(ph, '9_폰', true)
    const l = await ph.evaluate(() => [...document.querySelectorAll('.achips .achip')].map((a) => ({ no: a.querySelector('.no')?.textContent, nm: a.querySelector('.nm')?.textContent }))); await ph.tap('.composer .sendb'); const s = await sentOf(sid); await wait(500); await shot(ph, '9_폰-보낸-말', true)
    return { l, sent: s.who, text: s.t, ok: l.map((x) => x.no).join() === '#1,#2' && l[0].nm !== l[1].nm && s.who.join() === 'red,blue' && /이미지 #2/.test(s.t) }
  })
} finally { await br.close(); host.kill() }
let good = true; for (const [k, v] of Object.entries(out)) { good &&= v.ok; console.log(`${v.ok ? '✓' : '✗'} ${k}${v.ok && !process.env.V ? '' : ' ' + JSON.stringify(v)}`) }
process.exit(good ? 0 : 1)
