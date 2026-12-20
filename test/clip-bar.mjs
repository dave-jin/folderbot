// CB · 클립보드 칩은 입력 상자 안에 선다 (2026-12-20 Dave «클립보드 위치가 기존의 메시지나 내용을 가려서 보기 안좋아» · 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-20_클립보드-칩-목업`)
// ① 맥 1440: 새로 복사한 글이 + 옆 칩으로 선다 — 상자 밖으로 안 나가고, 상자 높이가 그대로고, 아랫줄이 안 넘친다 · 누르면 붙는다 · × 로 숨긴다 · 그림은 썸네일
// ② 좁은 채팅 칸(상자 346px · 440px): 아랫줄이 안 넘치고 «붙이기» 가 다 보인다 · 다른 단추가 안 밀려난다
// ③ 폰 390: 입력칸에 초점이 있으면 보내기 쪽에 «붙이기» — 상자 안 · 높이 그대로 · 누르면 붙는다 · 빈 클립보드면 그 단추가 까닭을 말한다
// 고치기 전 판(main 81a58fc)은 칩이 상자 위에 떠 있어 ①②③ 이 빨갛다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n))
const root = tmp('fb-vault-')
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: tmp('fb-claude-') }
const PORT = Number(process.env.CB_PORT || 7491), SHOTS = process.env.CB_SHOTS, base = `http://127.0.0.1:${PORT}`
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const until = async (f, n = 100) => { for (let i = 0; i < n; i++) { const v = await f().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 100)) } return null }
if (!(await until(async () => (await fetch(base + '/api/health')).ok))) throw new Error('호스트가 안 떴다')
const post = async (p, b) => (await fetch(base + '/api' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json()
const bot = await post('/bots/start', { rel: '3. Area/제품_Rondo' })
const ses = await post(`/bots/${bot.id}/sessions`, { name: '칩 보는 세션' })
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const bad = []
const check = (ok, what, got) => { console.log(`${ok ? '✅' : '🔴'} ${what}${ok ? '' : ' · ' + JSON.stringify(got)}`); if (!ok) bad.push(what) }
const geo = (pg) => pg.evaluate(() => {
  const q = (s) => document.querySelector(s), chip = q('.composer .clipg'), box = q('.composer').getBoundingClientRect()
  const inBox = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right }
  const go = chip?.querySelector('.clg-go'), bar = q('.composer > .cbar, .composer > .cright')
  return { h: box.height, w: box.width, chip: !!chip, inside: !!chip && inBox(chip), go: !!go && inBox(go) && go.scrollWidth <= go.clientWidth + 1, send: inBox(q('.composer .sendb')), over: bar.scrollWidth - bar.clientWidth }
})
const good = (g, h) => g.inside && g.go && g.send && g.over <= 0 && Math.abs(g.h - h) < 0.6
const LONG = '회의에서 정한 것: 다음 주 화요일까지 초안을 보내고 검토는 목요일에 한다'
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const open = async (phone) => {
  const ctx = await br.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  const pg = await ctx.newPage(); pg.setDefaultTimeout(10000); pg.on('pageerror', (e) => console.log('⚠ 페이지 오류', e.message))
  await pg.addInitScript((phone) => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark'); if (!phone) localStorage.setItem('fb:clipSeen', '1') }, phone)
  await pg.goto(`${base}/#bot=${bot.id}&s=${ses.id}`); await pg.waitForSelector('.composer .cin')
  if (!phone) {   // 맥 앱 다리는 화면이 뜬 뒤에 흉내 낸다 — 먼저 넣으면 앱이 나머지 다리까지 있다고 보고 첫 화면에서 멈춘다. 한 글자 쳤다 지우면 칩이 다리를 다시 본다
    await pg.evaluate(() => { window.__clip = { kind: 'empty', cc: 1 }; window.folderbotDesktop = { local: { clipPeek: async () => window.__clip } } })
    await pg.click('.composer .cin'); await pg.keyboard.type('x'); await pg.waitForSelector('.composer .cin[data-value="x"]'); await pg.keyboard.press('Backspace'); await pg.waitForSelector('.composer .cin[data-value=""]')
  }
  return pg
}
const shot = async (pg, n) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, n) }) }
const say = (pg) => pg.$eval('.composer .cin', (e) => e.textContent ?? '')
try {
  const mac = await open(false)
  const clip = async (c) => { await mac.evaluate((c) => { window.__clip = c; window.dispatchEvent(new Event('fb:clipseen')) }, c); await mac.waitForSelector(`.composer .clipg[data-kind="${c.kind}"]`) }
  const h0 = (await geo(mac)).h
  await clip({ kind: 'text', text: LONG, cc: 2 })
  let g = await geo(mac); check(good(g, h0), '① 맥 — 칩이 상자 안 · 높이 그대로 · 안 넘침', { g, h0 }); await shot(mac, '01_맥.png')
  await mac.evaluate(() => { document.documentElement.dataset.theme = 'light' }); await shot(mac, '02_맥-밝은-화면.png'); await mac.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  for (const w of [440, 346]) {
    await mac.evaluate((w) => { document.querySelector('.composer').style.width = w + 'px' }, w)
    g = await geo(mac); check(good(g, h0) && Math.abs(g.w - w) < 1, `② 좁은 칸 ${w}px — 안 넘치고 «붙이기» 가 다 보인다`, { g, h0 }); await shot(mac, `03_맥-좁은-칸-${w}.png`)
  }
  await mac.evaluate(() => { document.querySelector('.composer').style.width = '' })
  await mac.click('.composer .clipg .clg-use')
  check(await until(async () => (await say(mac)).includes(LONG)) && !(await mac.$('.composer .clipg')), '① 맥 — 누르면 붙고 칩은 사라진다', await say(mac))
  await mac.click('.composer .cin'); await mac.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+A`); await mac.keyboard.press('Backspace')
  await until(async () => !(await say(mac)).trim())
  await clip({ kind: 'image', mime: 'image/png', data: 'data:image/png;base64,' + PNG, cc: 3 })
  g = await geo(mac); check(good(g, h0) && !!(await mac.$('.composer .clipg img.clg-th')), '① 맥 — 그림은 썸네일 칩 · 높이 그대로', { g, h0 }); await shot(mac, '04_맥-그림.png')
  await mac.click('.composer .clipg .clg-x'); check(await until(async () => !(await mac.$('.composer .clipg'))), '① 맥 — × 로 숨긴다')

  const ph = await open(true)
  const p0 = (await geo(ph)).h
  await ph.tap('.composer .cin'); await ph.waitForSelector('.composer .clipg.tap')
  g = await geo(ph); check(good(g, p0), '③ 폰 — «붙이기» 가 상자 안 · 높이 그대로', { g, p0 }); await shot(ph, '05_폰.png')
  await ph.evaluate((p) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob(['<b>x</b>'], { type: 'text/html' }) })])); await ph.tap('.composer .clipg .clg-use')
  check(await until(async () => (await ph.$eval('.composer .clipg .clg-go', (e) => e.textContent)).includes('없어요')), '③ 폰 — 붙일 것이 없으면 단추가 까닭을 말한다', await ph.$eval('.composer .clipg', (e) => e.textContent))
  g = await geo(ph); check(good(g, p0), '③ 폰 — 까닭을 말할 때도 상자 안', { g, p0 }); await shot(ph, '06_폰-붙일-것-없음.png')
  await ph.evaluate((t) => navigator.clipboard.writeText(t), LONG); await ph.tap('.composer .clipg .clg-use')
  check(await until(async () => (await say(ph)).includes(LONG)) && !(await ph.$('.composer .clipg')), '③ 폰 — 누르면 붙고 단추는 사라진다', await say(ph))
} catch (e) { bad.push(String(e)); console.log('🔴', e) }
await br.close(); host.kill()
console.log(bad.length ? `clip-bar 실패 ${bad.length}건` : 'clip-bar ok'); process.exit(bad.length ? 1 : 0)
