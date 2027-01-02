/**
 * ═══ 오른쪽 패널 (2026-11-13 Dave 카드 «이대로 만든다» · 가안 둘째 묶음) ══════════════════════════════
 *
 * OT · 2027-01-02 «할 일 하나에 대화 하나» 로 오른쪽은 탭 셋이 됐다 — 할 일(대화 묶음 포함) · 파일 · 정보(개요 · 루틴 · 봇이 읽는 것 · 폴더).
 * 도구 막대(루틴 · 명령·스킬 · ⋯)의 것은 «정보» 탭으로 들어갔다.
 *   R1 호스트 — 개요는 폴더에 있는 것만 모은다(state.md 의 «현재 목표» 줄 그대로 · 제안 수 · 가장 이른 마감)
 *   R2 state.md 가 없어도 칸이 선다 — 누르면 입력칸에 말이 채워진다 · 파일이 생기면 따라 바뀐다
 *   R3 데스크톱 — 탭 셋이 저마다 제 것만 보인다 · 가로 넘침 없음
 *   R4 할 일이 많으면 칸 안에서 굴러 끝까지 · R5 적으면 안 구른다
 *   R6 «정보» 탭 — 루틴 줄 → 그 루틴 창 · 봇이 읽는 것 · 폴더 일 셋
 *   R7 내 답을 기다리는 대화가 생기면 «내 답 기다림 1» · 누르면 그 대화로 · 봇이 만든 파일이 «최근 만든 것» 에 선다
 *   R8 폰 — 같은 탭 셋 · 누를 것 44px · R9 관리자에는 탭도 개요도 없다
 *
 * 제 호스트를 따로 띄운다(임시 볼트 · 제 포트 · 인증 끔). 스모크가 불러 쓰고(`rightPanel`), 혼자서도 돈다(`node test/right-panel.mjs` · 먼저 `npm run build`).
 */
import { spawn, execSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { phoneTab } from './fixtures/phone.mjs'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const must = (cond, msg) => { if (!cond) throw new Error(msg) }
const GOAL = 'PRD v1.0 확정을 앞두고 Q2·Q5 답을 기다리는 중'
const STATE = `# Project State\n\n> 마지막 갱신: 2026-11-13 15:40\n> 상태: 진행 중\n> 현재 목표: ${GOAL}\n\n## 완료\n`

export async function rightPanel({ br, check, port = 7485, shots = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'fb-rp-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-rp-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-rp-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-rp-cc-'))
  const REL = '3. Area/제품_Rondo', abs = join(root, REL)
  for (const d of ['1. Inbox', '2. Projects', REL, `${REL}/01_기획`, '4. Resources', '5. Archive']) mkdirSync(join(root, d), { recursive: true })
  writeFileSync(join(abs, 'CLAUDE.md'), '# x\n'); writeFileSync(join(abs, 'readme.md'), '# 읽어 보기\n'); writeFileSync(join(abs, '01_기획/기획안.md'), '# 기획\n')
  writeFileSync(join(abs, 'todo.md'), '- [ ] 할 일 하나: 설명\n')
  const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_NO_AUTH: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: join(process.cwd(), 'test/fixtures/no-such-codex'), CLAUDE_CONFIG_DIR: claudeCfg }
  const base = `http://127.0.0.1:${port}`
  execSync(`node bin/folderbot.mjs init ${JSON.stringify(root)}`, { env, stdio: 'ignore' })
  const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(port)], { env })
  let out = ''; host.stdout.on('data', (d) => { out += d }); host.stderr.on('data', (d) => { out += d })
  const api = async (p, body, method) => { const r = await fetch(base + '/api' + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${p} → ${r.status} ${JSON.stringify(j).slice(0, 160)}`); return j }
  const until = async (f, msg, ms = 6000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return; await wait(100) } throw new Error('기다리다 끝남 — ' + msg) }
  try {
    let up = false; for (let i = 0; i < 80 && !up; i++) { try { await fetch(base + '/api/health'); up = true } catch { await wait(150) } }
    must(up, '검사 전제 깨짐 — 호스트가 안 떴다 ' + out.slice(-200))
    const bot = await api('/bots/start', { rel: REL })
    await api(`/bots/${bot.id}/routines`, { routines: [{ name: '아침 정리', cron: '0 9 * * *', prompt: '훑어 줘' }] }, 'PUT')
    const s1 = await api(`/bots/${bot.id}/sessions`, { name: '첫 대화' })
    const ovw = () => api(`/bots/${bot.id}/overview`)

    await check('R1 호스트 — 개요는 폴더에 있는 것만 모은다(«현재 목표» 줄 그대로 · 제안 수 · 가장 이른 마감)', async () => {
      const a = await ovw()
      must(a.hasState === false && a.goal === undefined && a.goalAt === undefined && a.mine.asks === 0 && a.mine.proposed === 0 && a.mine.due === undefined && Array.isArray(a.recent) && !a.recent.length, 'state.md 가 없을 때 ' + JSON.stringify(a))
      writeFileSync(join(abs, 'todo.md'), '- [ ] PRD v1.0 확정: 답 받기 📅 2026-11-21\n- [ ] 가격표 확정 📅 2026-11-30\n- [ ] 화면 캡처 정리 <!-- bot:proposed 2026-11-13 -->\n- [x] 끝난 일 📅 2026-11-01\n')
      writeFileSync(join(abs, 'state.md'), STATE)
      const b = await ovw()
      must(b.hasState === true && b.goal === GOAL && typeof b.goalAt === 'number' && b.goalAt > 0, '목표 줄 ' + JSON.stringify(b))
      must(b.mine.proposed === 1 && b.mine.due === '2026-11-21' && b.mine.asks === 0, '내가 나설 곳 ' + JSON.stringify(b.mine))
      writeFileSync(join(abs, 'state.md'), '# 메모만\n')
      const c = await ovw(); must(c.hasState === true && c.goal === undefined, '목표 줄이 없는 state.md ' + JSON.stringify(c))
    })
    if (!br) return

    // ── 화면 — state.md 가 없는 채로 시작한다
    execSync(`rm -f ${JSON.stringify(join(abs, 'state.md'))}`)
    const pg = await br.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const perrs = []; pg.on('pageerror', (e) => perrs.push(e.message))
    await pg.addInitScript(() => { localStorage.setItem('fb:pjtab', 'info'); localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
    await pg.goto(`${base}/#bot=${bot.id}&s=${s1.id}`)
    await pg.waitForSelector('.composer', { timeout: 10000 })
    await pg.waitForSelector('.panel .ovw', { timeout: 5000 })
    const ovText = () => pg.evaluate(() => (document.querySelector('.panel .ovw')?.textContent ?? '').replace(/\s+/g, ' ').trim())
    const closed = async (sel) => { for (let t = 0; t < 2000; t += 100) { if (!(await pg.$(sel))) return true; await wait(100) } return false }

    await check('R2 state.md 가 없어도 칸이 선다 — 누르면 입력칸에 말이 채워진다 · 파일이 생기면 따라 바뀐다', async () => {
      await until(async () => /state\.md 가 없어요/.test(await ovText()), '안내 줄이 안 선다 · ' + await ovText())
      if (shots) await pg.screenshot({ path: join(shots, 'rp-2-state-없음-desktop.png') })
      await pg.click('.panel .ovw .onone'); await wait(300)
      const filled = await pg.evaluate(() => document.querySelector('.composer .cin')?.value ?? document.querySelector('.composer .cin')?.textContent ?? '')
      must(/state\.md/.test(filled), '입력칸에 말이 안 채워졌다 ' + JSON.stringify(filled))
      await pg.evaluate(() => { const c = document.querySelector('.composer .cin'); if (c && 'value' in c) { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set; set?.call(c, ''); c.dispatchEvent(new Event('input', { bubbles: true })) } })
      // 파일이 생기면(봇이든 사람이든) 칸이 따라온다 — 호스트의 파일 감시 → 다시 받기
      await api(`/bots/${bot.id}/file`, { rel: 'state.md', text: STATE, force: true })
      await until(async () => (await ovText()).includes(GOAL), '목표 줄이 안 따라온다 · ' + await ovText(), 8000)
    })

    const tab = async (v) => { await pg.click(`.pj-v button[data-v="${v}"]`); await wait(300) }
    const has = (p = pg) => p.evaluate(() => { const q = document.querySelector('.panel'), on = (x) => !!q.querySelector(x); return { tabs: [...q.querySelectorAll('.pj-v button')].map((b) => b.textContent.trim()), cur: q.querySelector('.pj-v button[aria-checked="true"]')?.dataset.v, ov: on('.ovw'), todo: on('.tdwrap'), talk: on('[data-g="p-talk"]'), tree: on('.trow'), rt: on('[data-g="p-rt"]'), read: on('[data-g="p-read"] .hz'), folder: on('[data-g="p-folder"]'), bar: on('.ptools'), sw: q.scrollWidth, cw: q.clientWidth, docSw: document.documentElement.scrollWidth, vw: innerWidth } })
    await check('R3 데스크톱 — 탭 셋(할 일 · 파일 · 정보)이 저마다 제 것만 보인다 · 개요 글 · 가로 넘침 없음', async () => {
      const keys = (v) => ['ov', 'todo', 'talk', 'tree', 'rt', 'read', 'folder', 'bar'].filter((k) => v[k]).join(' ')
      const want = { todo: 'todo talk', files: 'tree', info: 'ov rt read folder' }
      for (const v of ['todo', 'files', 'info']) {
        await tab(v); await until(async () => keys(await has()) === want[v], `«${v}» 탭에 선 것이 다르다 ` + JSON.stringify(await has()), 4000)
        const o = await has(); must(JSON.stringify(o.tabs) === JSON.stringify(['할 일', '파일', '정보']) && o.cur === v && o.sw <= o.cw + 1 && o.docSw <= o.vw, `«${v}» 탭 ` + JSON.stringify(o))
        if (shots) await pg.screenshot({ path: join(shots, `rp-3-${v}-desktop.png`) })
      }
      const o = await pg.evaluate(() => { const og = document.querySelector('.panel .ovw .og'); return { text: (document.querySelector('.panel .ovw')?.textContent ?? '').replace(/\s+/g, ' '), ogLines: Math.round(og.getBoundingClientRect().height / parseFloat(getComputedStyle(og).lineHeight)) } })
      must(o.text.includes('개요') && o.text.includes(GOAL) && /내가 나설 곳 1/.test(o.text) && /제안 1/.test(o.text) && /마감/.test(o.text) && /state\.md · todo\.md · \d+\/\d+ \d\d:\d\d/.test(o.text), '개요 글 ' + JSON.stringify(o.text))
      must(o.ogLines >= 1 && o.ogLines <= 3, '목표 줄이 세 줄을 넘는다 ' + o.ogLines)
    })

    const list = () => pg.evaluate(() => { const b = document.querySelector('.panel .tdwrap'), p = document.querySelector('.panel').getBoundingClientRect(); return { rows: b.querySelectorAll('.todo:not(.addbtn):not(.add), .tprop').length, over: b.scrollHeight - b.clientHeight, botB: Math.round(b.getBoundingClientRect().bottom), pB: Math.round(p.bottom) } })
    await check('R4 할 일이 많으면 칸 안에서 굴러 끝까지 보인다 · 칸은 패널을 안 넘는다', async () => {
      await tab('todo')
      writeFileSync(join(abs, 'todo.md'), Array.from({ length: 40 }, (_, i) => `- [ ] 할 일 ${String(i + 1).padStart(2, '0')}: 설명${i === 0 ? ' 📅 2026-11-21' : ''}`).join('\n') + '\n- [ ] 화면 캡처 정리 <!-- bot:proposed 2026-11-13 -->\n')
      await until(async () => (await list()).rows >= 40, '할 일이 안 따라온다 ' + JSON.stringify(await list())); await wait(300)
      const a = await list(); must(a.over > 0 && a.botB <= a.pB + 1, '많을 때 ' + JSON.stringify(a))
      if (shots) await pg.screenshot({ path: join(shots, 'rp-4-할일-많음-desktop.png') })
      const seen = await pg.evaluate(() => { const b = document.querySelector('.panel .tdwrap'); const r0 = [...b.querySelectorAll('.ttx')].find((e) => e.textContent === '할 일 40'); r0?.scrollIntoView({ block: 'center' }); const r = r0?.getBoundingClientRect(), q = b.getBoundingClientRect(); const mid = !!r && r.top >= q.top && r.bottom <= q.bottom + 1; b.scrollTop = b.scrollHeight; const t = b.querySelector('[data-g="p-talk"] .sadd')?.getBoundingClientRect(); const end = !!t && t.bottom <= q.bottom + 1; b.scrollTop = 0; return { mid, end } })
      must(seen.mid && seen.end, '끝까지 굴려도 마지막 할 일이나 «새 대화» 가 안 보인다 ' + JSON.stringify(seen))
    })

    await check('R5 할 일이 적으면 구르지 않는다', async () => {
      writeFileSync(join(abs, 'todo.md'), '- [ ] PRD v1.0 확정: 답 받기 📅 2026-11-21\n- [ ] 가격표 확정\n- [ ] 화면 캡처 정리 <!-- bot:proposed 2026-11-13 -->\n')
      await until(async () => (await list()).rows <= 4, '할 일이 안 따라온다'); await wait(300)
      const a = await list(); must(a.over <= 1, '적을 때 ' + JSON.stringify(a))
    })

    await check('R6 «정보» 탭 — 루틴 줄을 누르면 그 루틴 창 · 봇이 읽는 것에 CLAUDE.md · 폴더 일 셋(색 · 빼기 · 은퇴) · 한 줄씩', async () => {
      await tab('info')
      const r = await pg.evaluate(() => { const t = (q) => [...document.querySelectorAll(q)].map((x) => (x.textContent ?? '').replace(/\s+/g, ' ').trim()); const w = document.querySelector('[data-g="p-rt"] .rwhen'); return { rt: [...document.querySelectorAll('[data-g="p-rt"] .kv .n')].map((x) => x.textContent.trim()), when: w && w.getBoundingClientRect().width > 4 ? w.textContent : '', read: t('[data-g="p-read"] .n'), folder: t('[data-g="p-folder"] button'), tall: [...document.querySelectorAll('.pj-i button')].map((b) => Math.round(b.getBoundingClientRect().height)).filter((h) => h > 40) } })
      must(JSON.stringify(r.rt) === JSON.stringify(['아침 정리', '루틴 고치기']) && r.when.length > 1, '루틴 줄 ' + JSON.stringify(r))
      must(r.read.includes('CLAUDE.md') && !r.tall.length, '봇이 읽는 것 ' + JSON.stringify(r))
      must(['색 바꾸기', '목록에서 빼기', '은퇴'].every((k) => r.folder.some((x) => x.startsWith(k))), '폴더 일 ' + JSON.stringify(r.folder))
      await pg.click('[data-g="p-rt"] .kv:has-text("아침 정리")'); await pg.waitForSelector('.modal.rted', { timeout: 4000 }); await wait(300)
      await pg.keyboard.press('Escape'); must(await closed('.modal.rted'), '루틴 창이 안 닫힌다')
    })

    await check('R7 내 답을 기다리는 대화가 생기면 «답 대기 1» · 누르면 그 대화로 · 봇이 만든 파일이 «최근 만든 것» 에', async () => {
      const s2 = await api(`/bots/${bot.id}/sessions`, { name: '승인 대화' })
      await api(`/sessions/${s2.id}/send`, { text: '승인이 필요한 일 해 줘' })
      await until(async () => (await api(`/sessions/${s2.id}/chat`)).info.state === 'awaiting_input', '승인 대기가 안 된다')
      must((await ovw()).mine.asks === 1, '호스트 답 대기 수 ' + JSON.stringify((await ovw()).mine))
      await until(async () => /내가 나설 곳 2/.test(await ovText()) && /내 답 기다림 1/.test(await ovText()), '«답 대기 1» 이 안 선다 · ' + await ovText(), 8000)
      must(await pg.evaluate(() => !!document.querySelector('.panel .ovw .om .dot.wait')), '기다림 점이 없다')
      if (shots) await pg.screenshot({ path: join(shots, 'rp-7-답-대기-desktop.png') })
      await pg.click('.panel .ovw .om button:has-text("내 답 기다림")')
      await pg.waitForFunction((sid) => location.hash.includes(sid), s2.id, { timeout: 4000 })
      const chat = await api(`/sessions/${s2.id}/chat`)
      await api(`/sessions/${s2.id}/permission`, { requestId: chat.info.pending[0].requestId, allow: true })
      await until(async () => (await ovw()).recent.some((x) => x.rel === 'stub-output.md'), '호스트 «최근 만든 것» 에 없다 ' + JSON.stringify((await ovw()).recent), 8000)
      await until(async () => /최근 만든 것/.test(await ovText()) && /stub-output\.md/.test(await ovText()) && !/내 답 기다림/.test(await ovText()), '화면이 안 따라온다 · ' + await ovText(), 8000)
      await pg.click('.panel .ovw .or button:has-text("stub-output.md")')
      await pg.waitForFunction(() => /stub-output\.md/.test(document.querySelector('.docwrap')?.textContent ?? ''), null, { timeout: 5000 })
      must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await pg.close()

    await check('R8 폰 — 프로젝트의 탭 셋이 저마다 제 것만 보인다 · 명령·스킬은 없다(9/23) · 누를 것 44px · 루틴 줄을 누르면 그 루틴 창 · 아래에 빈 띠가 없다', async () => {
      const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
      const ph = await ctx.newPage(); const errs = []; ph.on('pageerror', (e) => errs.push(e.message))
      try {
        await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
        await ph.goto(`${base}/#bot=${bot.id}&s=${s1.id}`)
        await ph.waitForSelector('.composer', { timeout: 10000 }); await wait(500)
        const keys = (v) => ['ov', 'todo', 'talk', 'tree', 'rt', 'read', 'folder', 'bar'].filter((k) => v[k]).join(' ')
        for (const [v, want] of [['files', 'tree'], ['todo', 'todo talk'], ['info', 'ov rt folder']]) {
          await phoneTab(ph, bot.id, v); await until(async () => keys(await has(ph)) === want, `폰 «${v}» 탭에 선 것이 다르다 ` + JSON.stringify(await has(ph)), 5000)
          const o = await has(ph); must(o.sw <= o.cw + 1 && o.docSw <= o.vw, `폰 «${v}» 가로 넘침 ` + JSON.stringify(o))
          if (shots) await ph.screenshot({ path: join(shots, `rp-8-${v}-phone.png`) })
        }
        const r = await ph.evaluate(() => { const w = document.querySelector('[data-g="p-rt"] .rwhen'); return { when: w && w.getBoundingClientRect().width > 4 ? w.textContent : '', small: [...document.querySelectorAll('.pj-i button, .pj-v button')].map((b) => [b.textContent.trim().slice(0, 12), Math.round(b.getBoundingClientRect().height)]).filter((x) => x[1] < 44) } })
        must(r.when.length > 1 && !r.small.length, '폰 «정보» 의 줄 ' + JSON.stringify(r))
        // AL(`docs/LAYOUT.md` 불변식 1) · 안전영역은 한 곳에서만 센다 — 패널은 이미 하단 탭 위에 놓이므로 `--sab` 를 또 더하면 그만큼 빈 띠가 생긴다
        const gap = () => ph.evaluate(() => Math.round(document.querySelector('.tabbar').getBoundingClientRect().top - document.querySelector('.panel').getBoundingClientRect().bottom))
        const g0 = await gap(); await ph.evaluate(() => document.documentElement.style.setProperty('--sab', '34px')); await wait(300); const g1 = await gap(); await ph.evaluate(() => document.documentElement.style.removeProperty('--sab')); await wait(300)
        must(Math.abs(g1 - g0) <= 2, '패널이 안전영역을 또 센다 ' + JSON.stringify({ g0, g1 }))
        await ph.tap('[data-g="p-rt"] .kv:has-text("아침 정리")'); await ph.waitForSelector('.modal.rted', { timeout: 4000 })
        must(!errs.length, '화면 오류 ' + errs.join(' | '))
      } finally { await ctx.close() }
    })

    await check('R9 관리자에는 프로젝트의 탭도 개요도 없다 · 루틴 · 파일 · 정리 대기로 가는 단추가 있다', async () => {
      const og = await br.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
      try {
        await og.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
        await og.goto(`${base}/#bot=orch&full=1`); await og.waitForSelector('[data-admin]', { timeout: 10000 }); await wait(500)
        const o = await og.evaluate(() => ({ ov: !!document.querySelector('.ovw'), seg: !!document.querySelector('.pj-v'), ad: [...document.querySelectorAll('[data-admin] [data-ad]')].map((b) => b.dataset.ad) }))
        must(!o.ov && !o.seg && ['routines', 'files', 'inbox', 'settings'].every((k) => o.ad.includes(k)), '관리자 ' + JSON.stringify(o))
        if (shots) await og.screenshot({ path: join(shots, 'rp-9-관리자-desktop.png') })
      } finally { await og.close() }
    })
  } finally { host.kill() }
}

// ── 혼자 돌 때 ─────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let red = 0, green = 0, br = null
  try { const { chromium } = await import('playwright-core'); br = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] }) } catch (e) { console.log('(화면 검사를 못 돈다 — 브라우저 없음:', String(e.message ?? e).split('\n')[0], ')'); process.exit(1) }
  try { await rightPanel({ br, shots: 'test/tmp', check: async (name, f) => { try { await f(); green++; console.log('✓', name) } catch (e) { red++; console.log('✗', name, '—', String(e.message ?? e).split('\n')[0]) } } }) } catch (e) { red++; console.log('✗', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')) }
  await br.close()
  console.log(`\n${red ? '🔴' : '✅'} 오른쪽 패널 — ✓ ${green} · ✗ ${red}`); process.exit(red ? 1 : 0)
}
