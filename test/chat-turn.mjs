// DZ · 질문과 답이 갈려 보인다 (2026-12-21 Dave «질문과 답이 명확하지 못한것 같아» · 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-21_채팅-질문과-답-목업`)
// ① 질문은 오른쪽 말풍선 · 답은 왼쪽 전체 폭(기기 이름이 말풍선 밖인지는 스모크가 잰다) ② 답 앞의 글과 도구는 회색 줄 한 묶음 — 답보다 어둡고 작다 · 누르면 펼친다(전부 / 한 단계 / 앞 단계)
// ③ 읽은 그림 · PDF · html 은 답 위에 미리보기(지워진 파일은 빠진다) · 붙인 그림은 질문 안 · 새로 쓴 글은 답 아래 카드 ④ 도는 중에는 지금 단계가 밝다 ⑤ 첫 장 그림 길은 비밀 자리와 주소 토큰을 막는다
// ⑥ 턴 도중의 요약 줄(«여기까지 요약했어요»)은 답 앞에 쌓이지 않고, 과정을 펼치면 요약이 일어난 자리에 선다(RC · 2026-12-26)
// 맥 1440 · 폰 390 둘 다. 고치기 전 판(main f3979cf)은 ①~⑤ 가 빨갛다. `npm run qa` 에서 돈다. 실패면 exit 1. `DZ_SHOTS=<폴더>` 면 캡처를 남긴다.
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { deflateSync, crc32 } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n))
const root = tmp('fb-vault-'), REL = '3. Area/제품_Rondo', dir = join(root, REL)
for (const d of ['1. Inbox', '2. Projects', REL, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
/** 줄무늬 그림 — 첫 장 그림이 원본 비율로 서는지 눈으로 보려고 크기를 준다 */
const png = (w, h, [r, g, b]) => {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3, k = y < h * 0.12 ? 0.5 : (y >> 4) % 3 === 0 && x > w * 0.1 && x < w * 0.8 ? 0.75 : 1; raw[o] = r * k; raw[o + 1] = g * k; raw[o + 2] = b * k }
  const part = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const body = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', ihdr), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))])
}
const pdf = () => {
  const s = 'BT /F1 28 Tf 60 720 Td (Guide) Tj ET 60 690 300 3 re f 60 640 420 8 re f 60 610 380 8 re f'
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${s.length}>>stream\n${s}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
  let out = '%PDF-1.4\n'; const at = objs.map((o, i) => { const p = out.length; out += `${i + 1} 0 obj${o}endobj\n`; return p }); const x = out.length
  return out + `xref\n0 6\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`
}
const put = (n, d) => writeFileSync(join(dir, n), d)
put('CLAUDE.md', '# x\n'); put('readme.md', '# 채팅\n'); put('색.css', 'a\n')
put('화면-맥.png', png(720, 450, [90, 130, 190])); put('화면-폰.png', png(390, 844, [190, 130, 90])); put('붙인-그림.png', png(640, 420, [110, 170, 130])); put('안내.pdf', pdf())
put('시안.html', '<!doctype html><meta charset="utf-8"><body style="font:28px sans-serif;background:#f6f1e7;padding:40px"><h1>시안</h1><p>첫 화면입니다</p>')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: tmp('fb-claude-') }
const PORT = Number(process.env.DZ_PORT || 7519), SHOTS = process.env.DZ_SHOTS, base = `http://127.0.0.1:${PORT}`
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const until = async (f, n = 100) => { for (let i = 0; i < n; i++) { const v = await f().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 100)) } return null }
if (!(await until(async () => (await fetch(base + '/api/health')).ok))) throw new Error('호스트가 안 떴다')
const api = async (p, b) => (await fetch(base + '/api' + p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : undefined)).json()
const bot = await api('/bots/start', { rel: REL })
const ses = await api(`/bots/${bot.id}/sessions`, { name: '질문과 답' })
const idle = () => until(async () => { const c = await api(`/sessions/${ses.id}/chat`); return c.info?.state !== 'running' && c.items?.at(-1)?.kind === 'result' })
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const bad = []
const check = (ok, what, got) => { console.log(`${ok ? '✅' : '🔴'} ${what}${ok ? '' : ' · ' + JSON.stringify(got)}`); if (!ok) bad.push(what) }
const open = async (phone, theme = 'dark', sid = ses.id) => {
  const ctx = await br.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); pg.on('pageerror', (e) => { bad.push('페이지 오류'); console.log('🔴 페이지 오류', e.message) })
  await pg.addInitScript((t) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', t) }, theme)
  await pg.goto(`${base}/#bot=${bot.id}&s=${sid}`); await pg.waitForSelector('.chat-body .umsg')
  return pg
}
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, n) }) }
/** 화면에 보이는 한 턴의 자리와 색 */
const geo = (pg) => pg.evaluate(() => {
  const all = (s) => [...document.querySelectorAll('.chat-body ' + s)], last = (s) => all(s).at(-1), box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height } }
  /** 밝기 — 배경과의 차이가 클수록 또렷하다 */
  const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const bg = lum(getComputedStyle(document.body).backgroundColor), ink = (e) => (e ? Math.abs(lum(getComputedStyle(e).color) - bg) : -1), px = (e) => (e ? parseFloat(getComputedStyle(e).fontSize) : 0)
  const col = document.querySelector('.chat-body'), cs = getComputedStyle(col), c = col.getBoundingClientRect()
  const u = last('.umsg'), a = last('.amsg .md'), nt = all('.proc .nt:not(.more)').at(0)
  return { col: { l: c.left + parseFloat(cs.paddingLeft), r: c.right - parseFloat(cs.paddingRight) }, over: Math.max(col.scrollWidth - col.clientWidth, document.documentElement.scrollWidth - innerWidth),
    u: box(u), a: box(a), proc: box(last('.proc')), shots: box(last('.shots')), made: box(last('.mkc')),
    ink: { nt: ink(nt), a: ink(a), bad: ink(last('.proc .mach .bad')) }, size: { nt: px(nt), a: px(a) },
    head: last('.proc .mach')?.innerText.replace(/\s+/g, ' ').trim(), nts: all('.proc .nt').map((e) => e.querySelector('.tx')?.textContent ?? e.textContent), tools: all('.proc .tl').length, loose: all(':scope > .tl, .tl').filter((e) => !e.closest('.proc')).length,
    seen: all('.shots .shot').map((e) => e.title), pics: all('.shots .shot img, .shots .shot .paper').length, plus: all('.shmore').length, chipH: Math.max(0, ...all('.files > .fpair').map((e) => e.getBoundingClientRect().height)), pin: document.querySelector('.pinq')?.textContent ?? '', asked: all('.umsg .uth .shot').map((e) => e.title), askedChips: all('.umsg .fchip').length, cards: all('.mkc').map((e) => e.innerText.replace(/\s+/g, ' ')), chips: all('.files > .fpair').map((e) => e.innerText.trim()),
    minTap: Math.min(...all('.proc .mach, .proc .nt.more, .mkf .chip, .tls .tl .l').map((e) => e.getBoundingClientRect().height)) }
}).catch((e) => ({ err: String(e) }))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const look = async (pg, tag, phone) => {
  await until(async () => { const g = await geo(pg); return g.pics === 4 && g.plus === 0 }, 60)
  const g = await geo(pg)
  check(g.u && Math.abs(g.u.r - g.col.r) < 1.5 && g.u.l > g.col.l + 40, `① ${tag} — 질문은 오른쪽에 붙고 왼쪽이 비어 있다`, { u: g.u, col: g.col })
  check(g.a && Math.abs(g.a.l - g.col.l) < 1.5, `① ${tag} — 답은 왼쪽에서 시작한다`, { a: g.a, col: g.col })
  check(g.proc && g.u.b <= g.proc.t && g.proc.b <= g.a.t, `② ${tag} — 질문 → 과정 → 답 차례`, { u: g.u, proc: g.proc, a: g.a })
  check(/6단계/.test(g.head ?? '') && /실패 1/.test(g.head ?? ''), `② ${tag} — 머리 줄이 단계 수와 실패를 말한다`, g.head)
  check(same(g.nts, ['앞 3단계 더 보기', '검사를 돌립니다. 빠진 색이 하나 있어 실패할 수 있습니다.', '색을 채워 넣습니다.', '정리한 내용을 파일로 남깁니다.']), `② ${tag} — 앞 단계는 접고 마지막 셋만`, g.nts)
  check(g.tools === 0 && g.loose === 0, `② ${tag} — 접힌 채로는 도구 줄이 없다`, { tools: g.tools, loose: g.loose })
  check(g.ink.nt > 0 && g.ink.nt < g.ink.a * 0.8 && g.size.nt <= g.size.a, `② ${tag} — 진행 글은 답보다 어둡고 더 크지 않다`, { ink: g.ink, size: g.size })
  check(same(g.seen, ['화면-맥.png', '화면-폰.png', '안내.pdf', '시안.html']) && g.pics === 4 && g.plus === 0 && g.shots.b <= g.a.t, `③ ${tag} — 읽은 파일 넷이 답 위에(지워진 그림은 «+1» 로도 안 센다)`, { seen: g.seen, pics: g.pics, plus: g.plus })
  check(same(g.asked, ['붙인-그림.png']) && g.askedChips === 0, `③ ${tag} — 붙인 그림은 질문 안 미리보기 하나`, { asked: g.asked, chips: g.askedChips })
  check(g.cards.length === 1 && /채팅 화면 정리/.test(g.cards[0]) && /정리\.md/.test(g.cards[0]) && g.made.t >= g.a.b && g.chips.length === 2 && g.chipH < 60, `③ ${tag} — 새로 쓴 글은 카드, 나머지 둘은 칩`, { cards: g.cards, chips: g.chips, h: g.chipH })
  check(!/첨부 파일|var\/folders/.test(g.pin), `① ${tag} — 위에 붙는 질문에 첨부 경로가 안 섞인다`, g.pin)
  check(g.over <= 0, `${tag} — 가로로 안 넘친다`, g.over)
  if (phone) check(g.minTap >= 43.5, `${tag} — 누를 것은 44px`, g.minTap)
  return g
}
try {
  await api(`/bots/${bot.id}/send`, { sessionId: ses.id, text: '안녕' }); await idle()
  await api(`/bots/${bot.id}/send`, { sessionId: ses.id, client: { tier: 'phone' }, text: `과정턴 — 채팅에서 어디부터 답인지 알기 어려워요. 고쳐 주세요 @붙인-그림.png\n\n첨부 파일 (읽어서 참고해):\n- ${join(dir, '붙인-그림.png')}` }); await idle()
  const mac = await open(false), ph = await open(true), light = await open(false, 'light')
  await Promise.all([look(mac, '맥'), look(ph, '폰', true), look(light, '맥 밝은 화면')])
  await Promise.all([shot(mac, '01_맥.png'), shot(ph, '02_폰.png'), shot(light, '03_맥-밝은-화면.png')])

  await mac.click('.proc .nt:has-text("검사를 돌립니다")'); let g = await geo(mac)
  check(g.tools === 1, '② 맥 — 한 단계를 누르면 그 단계의 도구만', g.tools); await shot(mac, '04_맥-한-단계.png')
  await mac.click('.proc .nt:has-text("검사를 돌립니다")'); await mac.click('.proc .nt.more'); g = await geo(mac)
  check(g.nts.length === 6 && g.tools === 0, '② 맥 — «앞 단계 더 보기» 는 진행 글만 다 편다', g.nts)
  await mac.click('.chat-body .proc .mach >> nth=-1'); g = await geo(mac)
  check(g.tools === 11 && g.over <= 0, '② 맥 — 머리 줄을 누르면 도구까지 전부', { tools: g.tools, over: g.over }); await shot(mac, '05_맥-전부.png')
  await ph.tap('.proc .nt:has-text("색을 채워")'); g = await geo(ph)
  check(g.tools === 11 && g.over <= 0 && g.minTap >= 43.5, '② 폰 — 어느 줄을 눌러도 전부 펼친다', { tools: g.tools, over: g.over, tap: g.minTap }); await shot(ph, '06_폰-전부.png')
  await light.click('.shots .shot[title="안내.pdf"]'); check(await until(async () => !!(await light.$('.dtab:has-text("안내.pdf"), .doc :text("안내.pdf")'))), '③ 맥 — 미리보기를 누르면 문서 창에 열린다'); await shot(light, '07_맥-미리보기-열기.png')

  await mac.reload(); await mac.waitForSelector('.chat-body .umsg')
  await api(`/bots/${bot.id}/send`, { sessionId: ses.id, text: '과정턴 천천히' })
  const live = await until(async () => { const v = await mac.evaluate(() => { const p = document.querySelector('.proc.live-on'); const cur = p?.querySelector('.nt.cur'); return cur && p.querySelectorAll('.nt').length >= 3 ? { cur: cur.querySelector('.tx').textContent, prev: getComputedStyle(cur.closest('.stp').previousElementSibling.querySelector('.nt')).color, now: getComputedStyle(cur).color, spin: !!p.querySelector('.spin'), cards: document.querySelectorAll('.mkc').length } : null }); return v }, 80)
  check(live && live.spin && live.prev !== live.now, '④ 맥 — 도는 중에는 지금 단계가 밝고 앞 단계는 회색', live); await Promise.all([shot(mac, '08_맥-도는-중.png'), shot(ph, '09_폰-도는-중.png')])
  await idle(); check(await until(async () => !(await mac.$('.proc.live-on'))), '④ 맥 — 끝나면 도는 표시가 사라진다')

  const long = await api(`/bots/${bot.id}/sessions`, { name: '긴 턴' })
  await api(`/bots/${bot.id}/send`, { sessionId: long.id, text: '과정턴 요약두번' })
  await until(async () => { const c = await api(`/sessions/${long.id}/chat`); return c.info?.state !== 'running' && c.items?.at(-1)?.kind === 'result' })
  for (const [phone, tag] of [[false, '맥'], [true, '폰']]) {
    const pg = await open(phone, 'dark', long.id); await pg.waitForSelector('.chat-body .amsg')
    const lines = () => pg.evaluate(() => { const c = [...document.querySelectorAll('.chat-body [data-compact-line]')], col = document.querySelector('.chat-body')
      return { n: c.length, out: c.filter((e) => !e.closest('.proc')).length, over: col.scrollWidth - col.clientWidth, row: [...document.querySelectorAll('.chat-body .proc .tls > .stp')].map((s) => [...s.children].map((e) => (e.matches('.gist') ? '글' : e.matches('[data-compact-line]') ? '요약' : '도구')).join(' ')) } })
    const shut = await lines(); check(shut.n === 0, `⑥ ${tag} — 접힌 채로는 요약 줄이 답 앞에 서지 않는다`, shut); await shot(pg, `10_${tag}-요약-접힘.png`)
    await pg.locator('.chat-body .proc .mach').first().click(); const all = await lines()
    check(all.n === 2 && all.out === 0 && all.over <= 0 && all.row[0] === '글 도구 요약 도구' && all.row[4] === '글 도구 요약', `⑥ ${tag} — 펼치면 요약이 일어난 자리에 하나씩`, all); await shot(pg, `11_${tag}-요약-펼침.png`)
  }

  const th = (rel, q = '') => fetch(`${base}/api/bots/${bot.id}/thumb?rel=${encodeURIComponent(rel)}${q}`)
  const gone = await th('없는-파일.png'), pic = await th('화면-맥.png'), out = await th('../'.repeat(12) + 'etc/passwd'), key = await th('../'.repeat(20) + `${env.FOLDERBOT_HOME.slice(1)}/config.json`)
  check(gone.status === 204 && gone.headers.get('x-thumb') === 'gone', '⑤ 없는 파일은 204', gone.status)
  check(process.platform === 'darwin' ? pic.status === 200 && /^image\//.test(pic.headers.get('content-type')) : pic.status === 200 || pic.status === 204, '⑤ 그림은 작은 그림으로', pic.status)
  check(out.status === 204 && key.status === 204, '⑤ 볼트 밖 비밀 자리는 안 준다', [out.status, key.status])
} catch (e) { bad.push(String(e)); console.log('🔴', e) }
await br.close(); host.kill()
console.log(bad.length ? `chat-turn 실패 ${bad.length}건` : 'chat-turn ok'); process.exit(bad.length ? 1 : 0)
