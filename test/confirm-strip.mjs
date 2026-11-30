// DX · «확인 기다림» 띠 + 입력칸 첨부 칩 (2026-11-29 Dave: «'확인 기다림' 항목 [읽지 않은 끝난 업무]를 초록색 박스로 추가해줘 ·
//      첨부 이미지 박스를 자유롭게 이동시키거나 마우스 오버 미리보기 기능이 많이 취약한데 함께 개선해줘» · 스크린샷_2241)
// ① 맥 레일: 다른 세션의 답이 끝나면 초록 띠에 그 세션 줄이 선다 · [✓] 는 열지 않고 읽음(호스트 readAt) · 새 답이 오면 다시 선다 · [보기] 는 그 세션으로
// ② 폰 홈(390): 같은 띠가 선다
// ③ 입력칸 칩: 그림 첨부는 칩 머리에 작은 그림 · 올리면 위에 미리보기 카드(그림이 다 보이고 칩을 덮지 않음) · 끌어서 글 맨 앞으로 옮겨진다
// ④ 세 줄 나눠 쓰기(11/29 Dave 카드): 답 대기가 늘면 초록 띠 줄이 그만큼 준다 — 대기 셋이면 초록 띠 없음(왼쪽 목록 A안 L6·L7 을 지킨다)
// 고치기 전 판(origin/main f43f37a)에서는 ①②③④ 모두 빨갛다(띠 없음 · 칩에 그림·카드 없음 · 끌어도 그대로). `npm run qa` 끝에서 돈다. 실패면 exit 1.
import { existsSync as __ex } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (__ex('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo/첨부', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
// 세로로 긴 그림(40×120) — 카드가 그림을 잘라 내면(cover) 높이가 160 에 못 미친다
writeFileSync(join(root, '3. Area/제품_Rondo/첨부/세로.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAB4CAIAAAAPEifNAAAAUElEQVR4nO3NQQkAAAgEsMtkJsMayxiCDPZfputExGKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWi8VisVgsFovFYrFYLBaLxWKxWCwWf4sXNyaj+HVcyMIAAAAASUVORK5CYII=', 'base64'))
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg }
const PORT = 7473, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => { const r = await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const bot = await api('/bots/start', { rel: '3. Area/제품_Rondo' })
const a = await api(`/bots/${bot.id}/sessions`, { name: '보는 세션' })
const b = await api(`/bots/${bot.id}/sessions`, { name: '끝난 일' })
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const sessOf = async (id) => (await api(`/bots/${bot.id}/sessions`)).find((x) => x.id === id)
const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = await f(); if (v) return v; await wait(250) } return null }
const out = {}; let ok = true
try {
  // ── ① 맥 레일 ──
  const pg = await br.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(400)
  await api(`/sessions/${b.id}/send`, { text: '되읊어: 다 했어요' })
  const row = `.side.left .dband .cx-it[data-sid="${b.id}"]`
  const seen = await until(() => pg.$(row))
  const look = seen ? await pg.evaluate((q) => { const r = document.querySelector(q); const box = r.closest('.dband'); return { text: r.textContent, head: box.querySelector('.cx-gl')?.textContent, border: getComputedStyle(box).borderTopColor, dot: getComputedStyle(r.querySelector('.cx-d')).backgroundColor, under: !!box.previousElementSibling?.classList.contains('wband') || !!box.previousElementSibling } }, row) : null
  out.band = { seen: !!seen, look, ok: !!seen && /확인 기다림/.test(look.head) && /끝난 일/.test(look.text) && /79, 191, 135/.test(look.dot) }
  // [✓] — 열지 않고 읽음
  if (seen) await pg.click(`${row} .cx-read`)
  const gone = await until(async () => !(await pg.$(row)))
  const rd = await until(async () => { const x = await sessOf(b.id); return x?.readAt && x.readAt >= x.lastReplyAt ? x : null })
  out.read = { gone: !!gone, readAt: rd?.readAt ?? null, ok: !!gone && !!rd }
  // 새 답이 오면 다시 선다 → [보기] 는 그 세션으로
  await api(`/sessions/${b.id}/send`, { text: '되읊어: 하나 더' })
  const back = await until(() => pg.$(row))
  if (back) await pg.click(`${row} .cx-see`)
  const went = await until(() => pg.evaluate((sid) => location.hash.includes(`s=${sid}`), b.id))
  out.again = { back: !!back, went: !!went, ok: !!back && !!went }

  // ── ③ 입력칸 칩 ── (보는 세션으로 돌아가 트리에서 끈 것처럼 첨부)
  await pg.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pg.waitForSelector('.composer .cin', { timeout: 15000 }); await wait(500)
  await pg.click('.composer .cin'); await pg.keyboard.type('이거 봐 줘 '); await wait(200)
  await pg.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/x-fb-rel', '첨부/세로.png'); document.querySelector('.composer').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) })
  const chip = await until(() => pg.$('.composer .cin .ichip'))
  const val0 = await pg.evaluate(() => document.querySelector('.composer .cin')?.dataset.value)
  const thumb = chip ? await until(() => pg.evaluate(() => { const i = document.querySelector('.composer .cin .ichip img.ith'); return i && i.complete && i.naturalWidth > 0 ? i.naturalWidth : 0 })) : 0
  // 미리보기 카드
  if (chip) { await pg.hover('.composer .cin .ichip'); }
  const card = chip ? await until(() => pg.evaluate(() => { const c = document.querySelector('.hovprev'); const i = c?.querySelector('img.th'); if (!c || !i || !i.complete || !i.naturalWidth) return null; const ch = document.querySelector('.composer .cin .ichip').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { imgH: Math.round(i.getBoundingClientRect().height), fit: getComputedStyle(i).objectFit, cardBottom: Math.round(r.bottom), chipTop: Math.round(ch.top) } })) : null
  await wait(300); const card2 = card ? await pg.evaluate(() => { const c = document.querySelector('.hovprev'); const ch = document.querySelector('.composer .cin .ichip').getBoundingClientRect(); return c ? { cardBottom: Math.round(c.getBoundingClientRect().bottom), chipTop: Math.round(ch.top) } : null }) : null
  out.chip = { val0, thumb, card, card2, ok: !!chip && thumb > 0 && !!card && card.fit === 'contain' && card.imgH > 160 && !!card2 && card2.cardBottom <= card2.chipTop }
  // 끌어서 글 맨 앞으로
  await pg.mouse.move(5, 5); await wait(400)
  let moved = null
  if (chip) {
    const cin = await pg.$('.composer .cin'); const bx = await cin.boundingBox()
    await pg.dragAndDrop('.composer .cin .ichip', '.composer .cin', { targetPosition: { x: 1, y: Math.min(10, bx.height / 2) } }); await wait(500)
    moved = await pg.evaluate(() => document.querySelector('.composer .cin')?.dataset.value)
  }
  out.drag = { before: val0, after: moved, ok: typeof moved === 'string' && moved.startsWith('@세로.png ') && /이거 봐 줘/.test(moved) && (moved.match(/@세로\.png/g) ?? []).length === 1 }
  // ── ⑤ 칩 복사·잘라내기·붙여넣기 (DY · 11/30 Dave «이미지 칩은 복사 했다가 다시 붙여넣기 하니깐 없어지네») ──
  //    실제 클립보드 이벤트를 칸에 쏜다(키 조합과 같은 길 — copy/cut/paste 이벤트). 바깥 글은 경로, 안은 칩으로 돌아와야 한다.
  const clipEv = (type, sel, dt) => pg.evaluate(({ type, sel, dt }) => {
    const cin = document.querySelector('.composer .cin'); cin.focus()
    const r = document.createRange()
    if (sel === 'chip') r.selectNode(cin.querySelector('.ichip')); else if (sel === 'all') r.selectNodeContents(cin); else { const l = cin.lastChild; if (l && l.nodeName === 'BR') r.setStartBefore(l); else { r.selectNodeContents(cin); r.collapse(false) } r.collapse(true) }
    const s = getSelection(); s.removeAllRanges(); s.addRange(r)
    const d = new DataTransfer(); for (const [k, v] of Object.entries(dt ?? {})) d.setData(k, v)
    cin.dispatchEvent(new ClipboardEvent(type, { clipboardData: d, bubbles: true, cancelable: true }))
    return { types: [...d.types], plain: d.getData('text/plain'), fb: d.getData('application/x-fb-chips') }
  }, { type, sel, dt })
  const cinVal = () => pg.evaluate(() => document.querySelector('.composer .cin')?.dataset.value ?? '')
  const copied = await clipEv('copy', 'chip')
  const cut = await clipEv('cut', 'all'); await wait(400)
  const afterCut = { val: await cinVal(), chips: await pg.$$eval('.composer .cin .ichip', (x) => x.length) }
  await clipEv('paste', 'end', { 'text/plain': cut.plain, 'application/x-fb-chips': cut.fb })
  const pasted = await until(() => pg.evaluate(() => { const c = document.querySelector('.composer .cin .ichip'); const i = c?.querySelector('img.ith'); return c && i && i.complete && i.naturalWidth > 0 ? { val: document.querySelector('.composer .cin').dataset.value } : null }))
  // 한 번 더 붙이면 같은 칩이 하나 더 — 첨부는 하나(같은 파일)
  await clipEv('paste', 'end', { 'text/plain': copied.plain, 'application/x-fb-chips': copied.fb }); await wait(400)
  const twice = { val: await cinVal(), chips: await pg.$$eval('.composer .cin .ichip', (x) => x.length) }
  out.clip = { copied: { plain: copied.plain, hasFb: !!copied.fb }, cut: cut.plain, afterCut, pasted, twice,
    ok: /\/첨부\/세로\.png$/.test(copied.plain) && !!copied.fb && !copied.plain.includes('@') && afterCut.val === '' && afterCut.chips === 0 && !!pasted && pasted.val.startsWith("@세로.png 이거 봐 줘") && twice.chips === 2 }
  await pg.close()

  // ── ② 폰 홈 ──
  await api(`/sessions/${b.id}/send`, { text: '되읊어: 폰에서도' })
  await until(async () => { const x = await sessOf(b.id); return x && x.state !== 'running' && x.lastReplyAt > (x.readAt ?? 0) })
  const ph = await br.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await ph.goto(base + '/'); await wait(1500)
  const prow = await until(() => ph.evaluate((sid) => { const r = document.querySelector(`.mhome .dband .cx-it[data-sid="${sid}"]`); return r ? { h: Math.round(r.getBoundingClientRect().height), see: !!r.querySelector('.cx-see') } : null }, b.id))
  out.phone = { prow, ok: !!prow && prow.h >= 40 && prow.see }
  await ph.close()

  // ── ④ 세 줄 나눠 쓰기 (11/29 Dave 카드) ── 안 읽은 끝난 일 둘 + 답 대기를 하나씩 늘린다: 대기 1 → 초록 2줄 · 대기 2 → 초록 1줄 + «외 1» · 대기 3 → 초록 띠 없음
  const c2 = await api(`/bots/${bot.id}/sessions`, { name: '둘째 끝난 일' })
  await api(`/sessions/${c2.id}/send`, { text: '되읊어: 끝' })
  await until(async () => { const x = await sessOf(c2.id); return x && x.state !== 'running' && x.lastReplyAt > (x.readAt ?? 0) })
  const pb = await br.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })
  await pb.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pb.goto(base + `/#bot=${bot.id}&s=${a.id}`); await pb.waitForSelector('.composer .cin', { timeout: 15000 })
  const bands = () => pb.evaluate(() => ({ w: document.querySelectorAll('.side.left .wband .cx-it').length, d: document.querySelectorAll('.side.left .dband .cx-it').length, more: document.querySelector('.side.left .dband .cx-more')?.textContent ?? '' }))
  await until(async () => (await bands()).d === 2)
  const steps = []
  for (let k = 1; k <= 3; k++) {
    const w = await api(`/bots/${bot.id}/sessions`, { name: `질문 ${k}` }); await api(`/sessions/${w.id}/send`, { text: '질문해: 어느 쪽?' })
    const want = [{ w: 1, d: 2, more: '' }, { w: 2, d: 1, more: '외 1' }, { w: 3, d: 0, more: '' }][k - 1]
    const got = await until(async () => { const b = await bands(); return b.w === want.w && b.d === want.d && b.more.startsWith(want.more) ? b : null }, 60)
    steps.push({ k, want, got: got ?? await bands() })
  }
  out.split = { steps, ok: steps.every((x) => x.got && x.got.w === x.want.w && x.got.d === x.want.d) }
  await pb.close()

  ok = out.band.ok && out.read.ok && out.again.ok && out.chip.ok && out.drag.ok && out.clip.ok && out.phone.ok && out.split.ok
  out.ok = ok
  console.log(JSON.stringify(out, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill() }
process.exit(ok ? 0 : 1)
