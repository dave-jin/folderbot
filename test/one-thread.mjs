// 한 줄기 오케스트레이터 + 폰 머리줄 ＋ (ON · 2026-12-03 Dave «가안 · 목업대로 · 지금 전부 만들어 메인에 배포»)
// ① 데스크톱 오케스트레이터: 세션 줄이 없고 «새 주제» 가 선다 · 폴더 봇에 맡긴 일(`bot_send`)이 작업 카드로 서고, 맡긴 세션의 승인이
//    카드 안에 그대로 떠서 거기서 허용하면 카드가 «끝났어요» 가 된다 · 오른쪽 «작업» 목록에 기다림 → 끝남으로 옮겨 간다
// ② 카드 [열기] → 폴더 봇 그 세션 + «‹ 오케스트레이터로» → 누르면 원래 주제로 돌아온다
// ③ 압축 경계(`compact_boundary`)가 오면 줄기에 구분선이 선다 · «새 주제» 를 누르면 새 주제 맨 위에 «‹ 이전 주제»
// ④ 폰(390): 머리줄 오른쪽 끝 ＋ 가 44pt 로 서고, 폴더 봇에서 누르면 바로 새 세션 · 오케스트레이터는 «새 주제» 이름 · «작업» 칩 → 시트
// 실패면 exit 1. `npm run qa` 끝에서 돈다. 캡처는 FB_SHOTS 폴더가 있으면 남긴다.
import { phoneTab } from './fixtures/phone.mjs'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const PW_CHROMIUM = process.env.PW_CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const SHOTS = process.env.FB_SHOTS || ''
const root = mkdtempSync(join(tmpdir(), 'fb-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-claude-'))
const AREA = '3. Area/제품_Rondo'
for (const d of ['1. Inbox', '2. Projects', AREA, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
writeFileSync(join(root, AREA, 'CLAUDE.md'), '# x\n')
const env = { ...process.env, FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_NO_MAC_NOTIFY: '1', FOLDERBOT_NO_AUTH: '1', CLAUDE_CONFIG_DIR: claudeCfg, FOLDERBOT_CODEX_BIN: '/nonexistent/codex' }
const PORT = 7474, base = `http://127.0.0.1:${PORT}`
await new Promise((res, rej) => { const p = spawn('node', ['bin/folderbot.mjs', 'init', root], { env }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error('init')))) })
const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(PORT)], { env }); process.on('exit', () => host.kill())
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (p, body) => (await (await fetch(base + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json())
const mcpToken = (u) => { const url = new URL(u); const key = Buffer.from(readFileSync(join(data, 'mcp.key'), 'utf8').trim(), 'base64url'); return createHmac('sha256', key).update(`${decodeURIComponent(url.pathname.slice(5))}\n${url.searchParams.get('sid') ?? ''}`).digest('base64url') }
const mcp = async (sid, name, args) => { const u = `${base}/mcp/orch?sid=${sid}`; return (await (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${mcpToken(u)}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json()) }
for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/health'); break } catch { await wait(250) } }
const area = await api('/bots/start', { rel: AREA })
const topic = await api('/bots/orch/sessions', { name: '주제 1' })
const orchSid = topic.id ?? topic.sessionId
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await wait(150) } return false }
const { chromium } = await import('playwright-core')
const br = await chromium.launch({ executablePath: PW_CHROMIUM, args: ['--no-sandbox'] })
const out = {}; let ok = true
try {
  // 오케스트레이터 워커가 한 번 떠야 MCP 비밀(`mcp.key`)이 생긴다
  await api(`/sessions/${orchSid}/send`, { text: '안녕' }); await until(() => existsSync(join(data, 'mcp.key'))); await until(async () => (await api(`/sessions/${orchSid}/chat`)).info?.state !== 'running')
  // 진짜 bot_send(오케스트레이터 MCP)로 폴더 봇의 소통 세션을 연다 — 글에 «승인» 이 있어 스텁이 승인을 묻는다
  const r = await mcp(orchSid, 'bot_send', { bot: area.id, text: '배포 전 검사 돌려 줘 — 승인 받고 긴답' })
  const sent = r.result?.content?.[0]?.text ?? ''
  const comm = /세션 (s_[a-z0-9]+)/.exec(sent)?.[1]
  const waited = await until(async () => (await api(`/bots/${area.id}/sessions`)).some((x) => x.id === comm && x.state === 'awaiting_input'))
  out.send = { sent, comm, waited, ok: !!comm && waited }
  // 오케스트레이터 대화에 그 bot_send 도구 줄이 서게 한다(스텁 트리거 — 실 CLI 가 MCP 를 부른 모양 그대로)
  writeFileSync(join(claudeCfg, 'stub-botsend.json'), JSON.stringify({ bot: area.name, sid: comm, text: '배포 전 검사 돌려 줘 — 승인 받고 긴답' }))
  await api(`/sessions/${orchSid}/send`, { text: '폴더봇에맡겨' })
  await until(async () => (await api(`/sessions/${orchSid}/chat`)).items?.some((x) => x.kind === 'tool' && x.name === 'mcp__folderbot__bot_send' && x.result))

  // ── 데스크톱 ──
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message))
  await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  await pg.goto(base + `/#bot=orch&full=1&s=${orchSid}`)
  await pg.waitForSelector('.taskcard', { timeout: 15000 }).catch(() => null)
  await until(() => pg.evaluate(() => document.querySelector('.taskcard')?.dataset.phase === 'wait'))
  const d1 = await pg.evaluate(() => {
    const c = document.querySelector('.taskcard')
    return { strip: !!document.querySelector('.sstrip'), newTopic: !!document.querySelector('[data-new-topic]'), phase: c?.dataset.phase, name: c?.querySelector('.tnm')?.textContent, perm: !!c?.querySelector('.tperm .card[data-kind="perm"] [data-act="allow"]'), cmd: c?.querySelector('.tperm .card .cmd')?.textContent ?? '', inGroup: !!document.querySelector('.grp .tl .nm')?.textContent?.includes('bot_send'),
      waitRow: [...document.querySelectorAll('[data-otg="wait"] .otr')].map((x) => x.dataset.otr) }
  })
  out.card = { ...d1, ok: !d1.strip && d1.newTopic && d1.phase === 'wait' && d1.name === '제품_Rondo' && d1.perm && /npm run qa/.test(d1.cmd) && !d1.inGroup && d1.waitRow.includes(comm) }
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'one-1-desktop-wait.png') })
  // 카드 안에서 허용 → 폴더 봇이 일을 마치면 카드가 «끝났어요» · 목록은 «오늘 끝남» 으로
  await pg.click('.taskcard .tperm [data-act="allow"]')
  const doneOk = await until(() => pg.evaluate(() => document.querySelector('.taskcard')?.dataset.phase === 'done'), 10000)
  const d2 = await pg.evaluate(() => ({ phase: document.querySelector('.taskcard')?.dataset.phase, label: document.querySelector('.taskcard .tst')?.textContent, done: [...document.querySelectorAll('[data-otg="done"] .otr')].map((x) => x.dataset.otr), wait: [...document.querySelectorAll('[data-otg="wait"] .otr')].map((x) => x.dataset.otr) }))
  out.allow = { doneOk, ...d2, ok: doneOk && d2.label === '끝났어요' && d2.done.includes(comm) && !d2.wait.includes(comm) }
  // OS · 답 요약 — 끝나면 먼저 앞 세 줄(«요약하는 중…»), 곧 Haiku 두 줄(«요약»)로 바뀐다 · [답 전문] 으로 전문 · 다시 접기
  const sumWait = await until(() => pg.evaluate(() => !!document.querySelector('[data-task-sum]')), 5000)
  const firstVia = await pg.evaluate(() => document.querySelector('[data-task-sum]')?.getAttribute('data-task-sum'))
  const sumLlm = await until(() => pg.evaluate(() => document.querySelector('[data-task-sum]')?.getAttribute('data-task-sum') === 'llm'), 15000)
  const s1 = await pg.evaluate(() => ({ head: document.querySelector('.tsum .tsk')?.textContent ?? '', lines: [...document.querySelectorAll('.tsum li')].map((x) => x.textContent), note: !!document.querySelector('.taskcard .tnote') }))
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'one-2-desktop-done.png') })
  await pg.click('[data-task-more]'); await wait(200)
  const full = await pg.evaluate(() => document.querySelector('[data-task-full]')?.textContent ?? '')
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'one-2b-desktop-full.png') })
  await pg.click('[data-task-more]'); await wait(150)
  const folded = await pg.evaluate(() => !document.querySelector('[data-task-full]') && document.querySelectorAll('.tsum li').length)
  out.summary = { sumWait, firstVia, sumLlm, ...s1, fullHas: /유닛 1567건/.test(full), folded, ok: sumWait && sumLlm && /^요약 · /.test(s1.head) && s1.lines.length === 2 && s1.lines[0] === '검사 셋 모두 통과' && !s1.note && /유닛 1567건/.test(full) && folded === 2 }
  // [열기] → 폴더 봇 그 세션 + «‹ 오케스트레이터로» → 돌아오기
  await pg.click('.taskcard [data-task-open]')
  const there = await until(() => pg.evaluate((a) => location.hash.includes(`bot=${a.bot}`) && location.hash.includes(a.s), { bot: area.id, s: comm }))
  const ret = await until(() => pg.evaluate(() => !!document.querySelector('[data-ret-orch]')))
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'one-3-desktop-folderbot.png') })
  await pg.click('[data-ret-orch]')
  // OT · 돌아오는 자리는 관리자 대화다
  const back = await until(() => pg.evaluate(() => /bot=orch/.test(location.hash) && !!document.querySelector('.taskcard')))
  const retGone = await pg.evaluate(() => !document.querySelector('[data-ret-orch]'))
  out.open = { there, ret, back, retGone, ok: there && ret && back && retGone }
  await pg.evaluate((s) => { location.hash = `bot=orch&full=1&s=${s}` }, orchSid); await pg.waitForSelector('[data-new-topic]')
  // 압축 경계 → 구분선
  await api(`/sessions/${orchSid}/send`, { text: '/compact' })
  const compactOk = await until(() => pg.evaluate(() => !!document.querySelector('[data-compact-line]')), 8000)
  out.compact = { compactOk, ok: compactOk }
  // «새 주제» → 새 세션 · 맨 위 «‹ 이전 주제 · 주제 1»
  await pg.click('[data-new-topic]')
  const newTopic = await until(() => pg.evaluate((s) => /s=s_/.test(location.hash) && !location.hash.includes(s), orchSid))
  await until(() => pg.evaluate(() => !!document.querySelector('[data-prev-topic]')))
  const prevTxt = await pg.evaluate(() => document.querySelector('[data-prev-topic]')?.textContent ?? '')
  const topics = (await api('/bots/orch/sessions')).filter((x) => !x.comm && !x.routine && !x.channel).map((x) => x.name)
  out.topic = { newTopic, prevTxt, topics, ok: newTopic && /이전 주제 · 주제 1/.test(prevTxt) && topics.includes('주제 2') }
  if (SHOTS) await pg.screenshot({ path: join(SHOTS, 'one-4-desktop-newtopic.png') })
  out.desktopErrs = errs
  await pg.close()

  // ── 폰 (390) ──
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const ph = await ctx.newPage(); const perrs = []; ph.on('pageerror', (e) => perrs.push(e.message))
  await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
  // OT · 대화 머리의 ＋ 는 새 세션이 아니라 «새로 적기» 칸을 연다 — 보던 프로젝트가 미리 붙어 있다
  await ph.goto(base + `/#bot=${area.id}&s=${comm}`); await ph.waitForSelector('.th.ph [data-new-work]', { timeout: 10000 }).catch(() => null); await wait(400)
  const p1 = await ph.evaluate(() => {
    const b = document.querySelector('.th.ph [data-new-work]'); if (!b) return null
    const r = b.getBoundingClientRect(), m = document.querySelector('.th.ph [data-th-more]').getBoundingClientRect(), n = document.querySelector('.th.ph .th-t').getBoundingClientRect()
    return { w: Math.round(r.width), h: Math.round(r.height), beforeMore: r.right <= m.left + 1, edge: Math.round(innerWidth - m.right), afterName: r.left >= n.right - 1, label: b.getAttribute('aria-label'), sw: document.documentElement.scrollWidth, vw: innerWidth }
  })
  // 관리자 카드에서 넘어온 대화 — 폰에서도 «‹ 관리자로» 가 두 줄 머리 밑에 서고, 고정 질문과 안 겹친다
  await ph.evaluate((r) => { sessionStorage.setItem('fb:ret-orch', JSON.stringify(r)); window.dispatchEvent(new Event('fb:ret-orch')) }, { botId: area.id, sid: comm, orchSid }); await ph.waitForSelector('[data-ret-orch]', { timeout: 4000 }).catch(() => null); await wait(300)
  const chip = await ph.evaluate(() => { const R = (q) => document.querySelector(q)?.getBoundingClientRect(), c = R('[data-ret-orch]'), h = R('.th.ph'), q = R('.pinq'); return c ? { under: c.top >= h.bottom, pin: !q || q.top >= c.bottom } : null })
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'one-5-phone-plus.png') })
  await ph.tap('.th.ph [data-new-work]'); await ph.waitForSelector('[data-capture]', { timeout: 4000 }).catch(() => null); await wait(300)
  const cap = await ph.evaluate(() => document.querySelector('[data-capture]')?.textContent ?? ''); await ph.keyboard.press('Escape'); await wait(300)
  out.phonePlus = { ...p1, cap, chip, ok: !!p1 && !!chip && chip.under && chip.pin && p1.w >= 44 && p1.h >= 44 && p1.beforeMore && p1.edge <= 16 && p1.afterName && p1.label === '새로 적기' && p1.sw <= p1.vw && cap.includes(area.name) }
  // PO · 오케스트레이터 — «새 주제» 는 오른쪽 위 ⋯ 안, 폴더가 끝낸 일은 «세션» 탭에 선다(«작업» 칩과 시트는 없어졌다)
  await ph.goto(base + `/#bot=orch&s=${orchSid}`); await ph.waitForSelector('[data-orch-more]', { timeout: 10000 }).catch(() => null); await wait(400)
  const p2 = await ph.evaluate(() => { const m = document.querySelector('[data-orch-more]')?.getBoundingClientRect(); return { more: m ? Math.min(m.width, m.height) : 0, hdr: Math.round(document.querySelector('.chat-hdr')?.getBoundingClientRect().bottom ?? 0), chip: !!document.querySelector('[data-task-chip]'), card: !!document.querySelector('.taskcard'), pinTop: Math.round(document.querySelector('.pinq')?.getBoundingClientRect().top ?? 9999), sum: document.querySelector('[data-task-sum]')?.getAttribute('data-task-sum'), sumR: Math.round(document.querySelector('.tsum')?.getBoundingClientRect().right ?? 0), vw: innerWidth, moreH: Math.round(document.querySelector('[data-task-more]')?.getBoundingClientRect().height ?? 0) } })
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'one-6-phone-orch.png') })
  await ph.tap('[data-orch-more]'); await ph.waitForSelector('.orch-m', { timeout: 4000 }).catch(() => null); await wait(300)
  const menu = await ph.evaluate(() => { const e = document.querySelector('.orch-m'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, topic: Math.round(e.querySelector('[data-new-topic]')?.getBoundingClientRect().height ?? 0) } })
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'one-7-phone-menu.png') })
  await ph.keyboard.press('Escape'); await phoneTab(ph, area.id, 'todo')
  await ph.evaluate(() => document.querySelector('.panel .sg-h[aria-expanded="false"]')?.click()); const rowH = await until(() => ph.evaluate((t) => { const e = document.querySelector(`.panel [data-sid="${t}"]`); return e ? Math.round(e.getBoundingClientRect().height) : 0 }, comm))
  if (SHOTS) await ph.screenshot({ path: join(SHOTS, 'one-8-phone-sessions.png') })
  out.phoneOrch = { ...p2, menu, rowH, ok: p2.sum === 'llm' && p2.sumR <= p2.vw && p2.moreH >= 36 && p2.more >= 44 && p2.pinTop >= p2.hdr - 1 && !p2.chip && p2.card && !!menu && menu.topic >= 44 && menu.l >= 0 && menu.r <= menu.vw && menu.b <= menu.vh + 1 && !!rowH }
  out.phoneErrs = perrs
  await ctx.close()

  ok = out.send.ok && out.card.ok && out.allow.ok && out.summary.ok && out.open.ok && out.compact.ok && out.topic.ok && out.phonePlus.ok && out.phoneOrch.ok && !errs.length && !perrs.length
  out.ok = ok
  console.log(JSON.stringify(out, null, 1))
} catch (e) { console.error('ERR', e, JSON.stringify(out)); ok = false } finally { await br.close(); host.kill() }
process.exit(ok ? 0 : 1)
