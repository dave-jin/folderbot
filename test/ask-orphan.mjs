// AO · 답을 기다리던 중에 Claude 프로세스가 밖에서 끝나도 다음 말을 보낼 수 있다 (2026-12-21 Dave 스크린샷_1442)
// 맥 1440 · 폰 390 각각: 미룬 질문 카드가 뜬다 → 그 세션의 CLI 만 SIGTERM → «내 답 기다림» 이 걷히고, 물었던 것이 글로 남고, 친 말이 대기열이 아니라 바로 나가 답이 온다.
// 고치기 전 판(main f3979cf)은 상태가 «답 기다림» 에 남아 빨갛다. `npm run qa` 에서 돈다. 실패면 exit 1.
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const tmp = (n) => mkdtempSync(join(tmpdir(), n))
const root = tmp('fb-vault-')
for (const d of ['1. Inbox', '2. Projects', '3. Area/제품_Rondo', '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, '3. Area/제품_Rondo/CLAUDE.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_HOME: tmp('fb-home-'), FOLDERBOT_DATA: tmp('fb-data-'), FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: tmp('fb-claude-') }
const PORT = Number(process.env.AO_PORT || 7497), SHOTS = process.env.AO_SHOTS, base = `http://127.0.0.1:${PORT}`
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const until = async (f, n = 100) => { for (let i = 0; i < n; i++) { const v = await f().catch(() => null); if (v) return v; await new Promise((r) => setTimeout(r, 100)) } return null }
if (!(await until(async () => (await fetch(base + '/api/health')).ok))) throw new Error('호스트가 안 떴다')
const post = async (p, b) => (await fetch(base + '/api' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json()
const bot = await post('/bots/start', { rel: '3. Area/제품_Rondo' })
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const bad = []
const check = (ok, what, got) => { console.log(`${ok ? '✅' : '🔴'} ${what}${ok ? '' : ' · ' + JSON.stringify(got)}`); if (!ok) bad.push(what) }
/** 이 검사 호스트가 띄운 그 세션의 워커만 — 부모 pid 와 세션 id 둘 다 맞아야 한다(다른 프로세스를 건드리지 않는다) */
const workerPid = (sid) => { for (const l of execFileSync('ps', ['-axo', 'pid=,ppid=,command=']).toString().split('\n')) { const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l); if (m && Number(m[2]) === host.pid && m[3].includes(sid)) return Number(m[1]) } return null }
const run = async (phone) => {
  const name = phone ? '폰' : '맥'
  const ses = await post(`/bots/${bot.id}/sessions`, { name: `끊긴 질문 ${name}` })
  const ctx = await br.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const pg = await ctx.newPage(); pg.setDefaultTimeout(10000); pg.on('pageerror', (e) => console.log('⚠ 페이지 오류', e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(`${base}/#bot=${bot.id}&s=${ses.id}`); await pg.waitForSelector('.composer .cin')
  const type = async (t) => { await (phone ? pg.tap('.composer .cin') : pg.click('.composer .cin')); await pg.keyboard.type(t); await (phone ? pg.tap('.composer .sendb') : pg.click('.composer .sendb')) }
  const body = () => pg.evaluate(() => document.body.innerText)
  await type('미룬질문')
  check(await until(async () => /내 답 기다림/.test(await body()) && !!workerPid(ses.id)), `${name} — 질문이 떠서 답을 기다린다`, (await body()).slice(-300))
  process.kill(workerPid(ses.id), 'SIGTERM')
  check(await until(async () => (await body()).includes('카드가 닫혔어요')), `${name} — 끊겼다고 말하고 무엇을 물었는지 남긴다`, (await body()).slice(-300))
  const b = await body(); check(b.includes('고를 것: 예 안 / 아니오 안') && !/위 요청에 답해 주세요/.test(b), `${name} — «내 답 기다림» 이 걷힌다`, b.slice(-300))
  const cut = await pg.evaluate(() => { const e = [...document.querySelectorAll('.meta .tx')].find((x) => x.textContent.includes('카드가 닫혔어요')); if (!e) return null; const r = e.getBoundingClientRect(); return { over: e.scrollWidth - e.clientWidth, lines: Math.round(r.height / parseFloat(getComputedStyle(e).lineHeight)), right: r.right <= innerWidth } })
  check(!!cut && cut.over <= 1 && cut.lines >= 3 && cut.right, `${name} — 물었던 것이 잘리지 않고 다 보인다`, cut)
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, `${phone ? '03_폰' : '01_맥'}-끊긴-뒤.png`) })
  await type('되읊어: 다음 말')
  const st = () => fetch(`${base}/api/bots/${bot.id}/sessions`).then((r) => r.json()).then((l) => (Array.isArray(l) ? l : l.sessions).find((x) => x.id === ses.id)?.state)
  check(await until(async () => (await st()) === 'done') && !/대기 1/.test(await body()), `${name} — 다음 말이 대기열에 안 묶이고 바로 나가 턴이 끝난다`, { st: await st(), b: (await body()).slice(-200) })
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, `${phone ? '04_폰' : '02_맥'}-다음-말.png`) })
  await ctx.close()
}
try { await run(false); await run(true) } catch (e) { console.log('🔴', e.message); bad.push(e.message) } finally { await br.close(); host.kill() }
process.exit(bad.length ? 1 : 0)
