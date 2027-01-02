/**
 * ═══ 왼쪽 칸 — 새로 적기 · 오늘 · 모든 일 · 프로젝트 목록 · 관리자 (OT · 2027-01-02 · 시안 `할일-대화-시안_2.html`) ══════════════════
 *  앞 판(PL · 2026-12-26)의 «지금 폴더» 칸 · 상황판 한 줄 · 숫자 줄 · 목록 접기는 없어졌다. 파일은 프로젝트의 «파일» 탭에, 나머지는 «관리자» 에 있다.
 *
 *   L1 데스크톱 — 새로 적기 → 오늘 → 모든 일 → 프로젝트 찾기 → 목록 → 관리자 · 지금 프로젝트도 제자리에 있고 표시가 있다(LS) · 옛 칸이 없다
 *   L2 숫자 — «모든 일» 은 열린 할 일 수 · 기다리는 대화가 없으면 «오늘» 에 숫자가 없다 · 줄의 숫자는 그 프로젝트의 열린 할 일
 *   L3 정렬 단추 하나가 메뉴 셋 + 프로젝트 현황 · 고르면 저장값 · 같은 단추 · ⎋ · 바깥으로 닫힌다
 *   L5 내 답을 기다리는 대화 — «오늘» 에 «답 N» · 그 프로젝트 줄에 점 · 누르면 «오늘» 맨 위 묶음에 있고, 답하면 줄어든다
 *   L6 창이 낮아도(700 · 520) 관리자가 바닥에 보이고 목록은 제 안에서만 굴러간다
 *   L8 프로젝트를 누르면 목록의 줄이 빠지거나 자리를 옮기지 않고 표시만 옮겨 간다(LS) · 오늘을 보면 표시가 없다
 *   L10 프로젝트 찾기 — 치는 대로 거르고 묶음은 그대로 · ↑ ↓ Enter 로 간다 · Esc 는 지운다 · 아직 시작 안 한 폴더는 아래에 · 없으면 없다고
 *   L11 중간 폭 — 아이콘 띠에 같은 자리 셋과 프로젝트가 다 있다 · 덮여 열린 목록도 같다
 *   L7 폰 — 아래 탭 셋 · 프로젝트 탭에 목록 · 찾기 칸은 굴려도 붙어 있다 · 누를 것 44px · 안전영역은 한 번만 · 프로젝트 안에 «대화» 가 보인다 · 관리자 얼굴
 *
 * 제 호스트를 따로 띄운다(임시 볼트 · 제 포트 · 인증 끔). 스모크가 불러 쓰고(`leftRail`), 혼자서도 돈다(`node test/left-rail.mjs` · 먼저 `npm run build`).
 */
import { spawn, execSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const must = (cond, msg) => { if (!cond) throw new Error(msg) }
const p2 = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

export async function leftRail({ br, check, port = 7487, shots = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'fb-lr-vault-')), data = mkdtempSync(join(tmpdir(), 'fb-lr-data-')), fbHome = mkdtempSync(join(tmpdir(), 'fb-lr-home-')), claudeCfg = mkdtempSync(join(tmpdir(), 'fb-lr-cc-'))
  const RELS = ['2. Projects/해커톤-제안', '2. Projects/PARA-AI', '3. Area/제품_Rondo', '3. Area/재무_CFO', '3. Area/사업_자문']
  for (const d of ['1. Inbox', '2. Projects', '3. Area', '4. Resources', '5. Archive', ...RELS]) mkdirSync(join(root, d), { recursive: true })
  for (const r of RELS) { writeFileSync(join(root, r, 'CLAUDE.md'), '# x\n'); writeFileSync(join(root, r, 'readme.md'), '# 읽어 보기\n') }
  mkdirSync(join(root, '3. Area/제품_Rondo/자료'), { recursive: true }); for (let i = 1; i <= 40; i++) writeFileSync(join(root, '3. Area/제품_Rondo', `메모-${p2(i)}.md`), '# x\n')
  mkdirSync(join(root, '3. Area/모임_독서'), { recursive: true })   // 아직 시작 안 한 폴더
  const soon = new Date(); soon.setDate(soon.getDate() + 3)
  writeFileSync(join(root, '3. Area/제품_Rondo/todo.md'), `- [ ] PRD 확정: 답 받기 📅 ${ymd(soon)}\n- [ ] 가격표 확정\n- [x] 끝난 일\n`)
  const env = { ...process.env, FOLDERBOT_QA: '1', FOLDERBOT_NO_AUTH: '1', FOLDERBOT_HOME: fbHome, FOLDERBOT_DATA: data, FOLDERBOT_CLI_BIN: join(process.cwd(), 'test/fixtures/stub-claude.mjs'), FOLDERBOT_CODEX_BIN: join(process.cwd(), 'test/fixtures/no-such-codex'), CLAUDE_CONFIG_DIR: claudeCfg }
  const base = `http://127.0.0.1:${port}`
  execSync(`node bin/folderbot.mjs init ${JSON.stringify(root)}`, { env, stdio: 'ignore' })
  const host = spawn('node', ['bin/folderbot.mjs', 'start', '--port', String(port)], { env })
  let out = ''; host.stdout.on('data', (d) => { out += d }); host.stderr.on('data', (d) => { out += d })
  const api = async (p, body, method) => { const r = await fetch(base + '/api' + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${p} → ${r.status} ${JSON.stringify(j).slice(0, 160)}`); return j }
  const until = async (f, msg, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return; await wait(100) } throw new Error('기다리다 끝남 — ' + msg) }
  try {
    let up = false; for (let i = 0; i < 80 && !up; i++) { try { await fetch(base + '/api/health'); up = true } catch { await wait(150) } }
    must(up, '검사 전제 깨짐 — 호스트가 안 떴다 ' + out.slice(-200))
    const bots = []; for (const r of RELS) bots.push(await api('/bots/start', { rel: r }))
    const [hack, , rondo, cfo, biz] = bots
    const s1 = await api(`/bots/${rondo.id}/sessions`, { name: '첫 대화' })
    const askPerm = async (botId, name) => { const s = await api(`/bots/${botId}/sessions`, { name }); await api(`/sessions/${s.id}/send`, { text: '승인이 필요한 일 해 줘' }); await until(async () => (await api(`/sessions/${s.id}/chat`)).info.state === 'awaiting_input', `${name} 이 승인 대기가 안 된다`); return s }
    if (!br) return

    const pg = await br.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const perrs = []; pg.on('pageerror', (e) => perrs.push(e.message))
    await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
    await pg.goto(`${base}/#bot=${rondo.id}&s=${s1.id}`)
    await pg.waitForSelector('.composer', { timeout: 10000 })
    await pg.waitForSelector('.side.left [data-nav="admin"]', { timeout: 6000 }); await wait(700)
    const closed = async (sel) => { for (let t = 0; t < 2500; t += 100) { if (!(await pg.$(sel))) return true; await wait(100) } return false }
    const escAll = async () => { for (let i = 0; i < 3 && await pg.$('.modal'); i++) { await pg.keyboard.press('Escape'); await wait(300) } }

    const rail = () => pg.evaluate(() => {
      const sb = document.querySelector('.side.left'), box = (q) => { const r = sb.querySelector(q)?.getBoundingClientRect(); return r ? { t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) } : null }, l = sb.querySelector('.sb-list')
      return { add: box('[data-new-work]'), today: box('[data-nav="today"]'), all: box('[data-nav="all"]'), find: box('.lhead'), list: box('.sb-list'), foot: box('.sb-foot'), admin: box('[data-nav="admin"]'), old: ['.curf', '.rspl', '.cx-line', '.numrow', '.cx-strip', '.rfiles', '.lfoldb'].filter((q) => sb.querySelector(q)),
        nAll: sb.querySelector('[data-nav="all"] .bd')?.textContent ?? null, nToday: sb.querySelector('[data-nav="today"] .bd')?.textContent ?? null, on: [...sb.querySelectorAll('[data-nav].on')].map((x) => x.dataset.nav).join(),
        listOn: [...l.querySelectorAll('.brow.on')].map((x) => x.dataset.id).join(), ids: [...l.querySelectorAll('.brow')].map((x) => x.dataset.id ?? x.dataset.rel), dots: [...l.querySelectorAll('.brow')].filter((x) => x.querySelector('.k-wait')).map((x) => x.dataset.id), secs: [...l.querySelectorAll('.secl')].map((x) => x.textContent), kb: l.querySelector('.kb')?.dataset.id ?? l.querySelector('.kb')?.dataset.rel ?? null, over: l.scrollHeight - l.clientHeight,
        sw: sb.scrollWidth, cw: sb.clientWidth, docSw: document.documentElement.scrollWidth, vw: innerWidth }
    })
    const toFolder = (id) => pg.click(`.side.left .sb-list .brow[data-id="${id}"]`), at = (id) => pg.waitForFunction((v) => location.hash.includes(v), id, { timeout: 4000 })

    await check('L1 데스크톱 — 새로 적기 → 오늘 → 모든 일 → 프로젝트 찾기 → 목록 → 관리자', async () => {
      const o = await rail(), seq = [o.add, o.today, o.all, o.find, o.list, o.admin]
      must(seq.every((x, i) => x && (!i || seq[i - 1].b <= x.t + 1)) && Math.abs(o.foot.b - 900) <= 1, '순서 ' + JSON.stringify(seq))
      must(!o.old.length, '옛 칸이 남았다 ' + o.old.join())
      must(o.ids.length === 5 && !o.ids.includes('orch') && o.ids.filter((x) => x === rondo.id).length === 1 && o.listOn === rondo.id && !o.on, '🔴 LS: 지금 프로젝트가 목록에서 빠졌거나 표시가 없다 ' + JSON.stringify({ ids: o.ids, on: o.listOn, nav: o.on }))
      must(o.sw <= o.cw + 1 && o.docSw <= o.vw, '가로 넘침 ' + JSON.stringify(o))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-1-평소-desktop.png') })
    })

    await check('L2 숫자 — «모든 일» 은 열린 할 일 수 · 기다리는 대화가 없으면 «오늘» 에 숫자가 없다', async () => {
      await until(async () => (await rail()).nAll === '2', '«모든 일» 의 수가 열린 할 일 2 가 아니다 ' + (await rail()).nAll); const o = await rail(); must(o.nToday === null && !o.dots.length, '기다리는 대화가 없는데 숫자나 점이 섰다 ' + JSON.stringify(o))
    })

    await check('L3 정렬 단추 하나가 메뉴 셋 + 프로젝트 현황 · 고르면 저장값 · 같은 단추 · ⎋ · 바깥으로 닫힌다', async () => {
      const btn = '.side.left .lhead .sortb', name = () => pg.getAttribute(btn, 'aria-label')
      must((await name()).includes('마감일'), '처음 정렬이 마감일이 아니다 ' + await name())
      await pg.click(btn); await pg.waitForSelector('.menu.sortm button', { timeout: 3000 }); await wait(250)
      const m = await pg.evaluate(() => { const el = document.querySelector('.menu.sortm'); const r = el.getBoundingClientRect(); return { opts: [...el.querySelectorAll('button[data-sort]')].map((b) => ({ k: b.dataset.sort, t: b.querySelector('b')?.textContent, on: b.getAttribute('aria-checked') })), inVw: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight } })
      must(JSON.stringify(m.opts.map((x) => x.t)) === JSON.stringify(['마감일', '사용자', '상태']) && m.opts[0].on === 'true' && m.inVw, '정렬 메뉴 ' + JSON.stringify(m))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-3-정렬-desktop.png') })
      await pg.click('.menu.sortm button[data-sort="state"]'); must(await closed('.menu.sortm'), '고른 뒤에도 메뉴가 남았다')
      const st = await pg.evaluate((b) => ({ t: document.querySelector(b).getAttribute('aria-label'), saved: localStorage.getItem('fb:railsort') }), btn)
      must(st.t.includes('상태') && st.saved === 'state', '고른 정렬이 단추 · 저장값에 안 남았다 ' + JSON.stringify(st))
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); await pg.click(btn); must(await closed('.menu.sortm'), '같은 단추로 안 닫힌다')
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); await pg.keyboard.press('Escape'); must(await closed('.menu.sortm'), '⎋ 로 안 닫힌다')
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); await pg.mouse.click(700, 400); must(await closed('.menu.sortm'), '바깥을 눌러도 안 닫힌다')
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); await pg.click('.menu.sortm button[data-sort="due"]'); await wait(200)
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); const lf = await pg.textContent('.menu.sortm .lf'); must(/프로젝트 현황 · 5개/.test(lf), '«프로젝트 현황» 의 수 ' + lf)
      await pg.click('.menu.sortm .lf'); await pg.waitForSelector('.modal.fsheet', { timeout: 3000 }); await wait(250)
      await escAll(); must(await closed('.modal'), '프로젝트 현황이 안 닫힌다')
    })

    await check('L5 내 답을 기다리는 대화 — «오늘» 에 «답 N» · 그 프로젝트 줄에 점 · 답하면 줄어든다', async () => {
      const w1 = await askPerm(cfo.id, '승인 하나'), w2 = await askPerm(hack.id, '승인 둘')
      await until(async () => { const o = await rail(); return o.nToday === '답 2' && o.dots.length === 2 && o.dots.includes(cfo.id) && o.dots.includes(hack.id) }, '«답 2» 나 점이 안 선다 ' + JSON.stringify(await rail()))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-5-답-대기-desktop.png') })
      await pg.click('.side.left [data-nav="today"]'); await pg.waitForSelector('[data-g="w-wait"]', { timeout: 5000 })
      const sids = await pg.$$eval('[data-g="w-wait"] [data-sid]', (l) => l.map((x) => x.dataset.sid)); must(sids.includes(w1.id) && sids.includes(w2.id), '«오늘» 의 묶음에 둘이 없다 ' + sids.join())
      await pg.locator(`[data-g="w-wait"] [data-sid="${w1.id}"]`).first().click(); await at(w1.id); await pg.locator('.card button', { hasText: /^허용/ }).first().click()
      await until(async () => { const o = await rail(); return o.nToday === '답 1' && o.dots.join() === hack.id }, '답했는데 안 줄었다 ' + JSON.stringify(await rail()))
      for (let i = 1; i < 5; i++) await askPerm(biz.id, '승인 더 ' + i); await until(async () => (await rail()).nToday === '답 5', '다섯이 안 센다 ' + (await rail()).nToday); must((await rail()).sw <= (await rail()).cw + 1, '가로 넘침')
    })

    await check('L6 창이 낮아도 관리자가 바닥에 보이고 목록은 제 안에서만 굴러간다', async () => {
      for (const h of [700, 420]) { await pg.setViewportSize({ width: 1440, height: h }); await wait(300); const o = await rail(); must(o.foot.b <= h + 1 && o.admin.b <= h + 1 && o.list.h >= 100 && o.list.b <= o.foot.t + 1, `${h} — 관리자나 목록 자리 ` + JSON.stringify(o))
        if (h === 420) { must(o.over > 0, '검사 전제 — 목록이 안 넘친다 ' + o.over); await pg.evaluate(() => { document.querySelector('.side.left .sb-list').scrollTop = 999 }); await wait(100); const z = await rail(); must(z.today.t === o.today.t && z.find.t === o.find.t && z.foot.t === o.foot.t, '목록을 굴리니 다른 칸이 움직였다'); if (shots) await pg.screenshot({ path: join(shots, 'lr-6-낮은-창-desktop.png') }) } }
      await pg.setViewportSize({ width: 1440, height: 900 }); await wait(200)
    })

    await check('L8 프로젝트를 누르면 목록은 그대로이고 표시만 옮겨 간다 · 오늘을 보면 표시가 없다', async () => {
      await toFolder(rondo.id); await at(rondo.id); await wait(400); const a = await rail(); await toFolder(cfo.id); await at(cfo.id); await wait(400); const b = await rail()
      must(a.listOn === rondo.id && b.listOn === cfo.id, '표시가 안 옮겨 갔다 ' + JSON.stringify([a.listOn, b.listOn])); must(JSON.stringify(b.ids) === JSON.stringify(a.ids) && b.list.t === a.list.t && b.list.h === a.list.h, '🔴 LS: 눌렀더니 목록의 줄이 빠지거나 자리를 옮겼다 ' + JSON.stringify({ a: a.ids, b: b.ids }))
      await pg.click('.side.left [data-nav="today"]'); await pg.waitForSelector('.planner'); await wait(300); const d = await rail(); must(d.on === 'today' && !d.listOn && JSON.stringify(d.ids) === JSON.stringify(a.ids), '오늘을 열었더니 ' + JSON.stringify({ on: d.on, listOn: d.listOn, ids: d.ids }))
      await pg.click('.side.left [data-nav="all"]'); await wait(300); must((await rail()).on === 'all', '모든 일에 표시가 없다'); await pg.click('.side.left [data-nav="admin"]'); await pg.waitForSelector('[data-admin]'); await wait(200); must((await rail()).on === 'admin', '관리자에 표시가 없다')
    })

    await check('L10 프로젝트 찾기 — 치는 대로 거르고 묶음은 그대로 · ↑ ↓ Enter 로 간다 · Esc 는 지운다 · 아직 시작 안 한 폴더는 아래에', async () => {
      const inp = '.side.left .lfind input'
      await pg.click(inp); await pg.keyboard.type('재무'); await wait(250)
      let o = await rail(); must(o.ids.length === 1 && o.ids[0] === cfo.id && o.kb === cfo.id && o.secs.length === 1, '«재무» 로 안 걸러진다 ' + JSON.stringify(o))
      await pg.keyboard.press('Escape'); await wait(200); o = await rail(); must(o.ids.length === 5 && await pg.inputValue(inp) === '', 'Esc 로 안 지워진다 ' + JSON.stringify(o.ids))
      await pg.keyboard.type('제'); await wait(250); o = await rail(); must(o.ids.includes(rondo.id) && o.ids.includes(hack.id), '지금 프로젝트도 찾기에는 나와야 한다 ' + JSON.stringify(o.ids))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-10-찾기-desktop.png') })
      const was = o.kb; await pg.keyboard.press('ArrowDown'); await wait(120); o = await rail(); must(o.kb && o.kb !== was, '↓ 로 안 움직인다 ' + JSON.stringify({ was, now: o.kb }))
      const to = o.kb === rondo.id ? (await pg.keyboard.press('ArrowDown'), await wait(120), (await rail()).kb) : o.kb
      await pg.keyboard.press('Enter'); await pg.waitForFunction((id) => location.hash.includes(id), to, { timeout: 4000 }); await wait(300); o = await rail(); must(o.listOn === to && await pg.inputValue(inp) === '' && o.ids.length === 5, 'Enter 로 안 간다 ' + JSON.stringify(o))
      await pg.click(inp); await pg.keyboard.type('독서'); await wait(250); o = await rail(); must(o.ids.length === 1 && o.ids[0] === '3. Area/모임_독서' && o.secs[0] === '아직 시작 안 한 폴더' && o.kb === '3. Area/모임_독서', '아직 시작 안 한 폴더가 안 나온다 ' + JSON.stringify(o))
      await pg.keyboard.press('Escape'); await pg.keyboard.type('없는이름zz'); await wait(250); must(await pg.$('.side.left .rnohit'), '없을 때 말이 없다'); await pg.keyboard.press('Escape')
      must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await check('L11 중간 폭 — 아이콘 띠에 같은 자리 셋과 프로젝트가 다 있다 · 덮여 열린 목록도 같다', async () => {
      await toFolder(rondo.id); await at(rondo.id); await pg.setViewportSize({ width: 1000, height: 900 }); await pg.waitForSelector('.strip.left'); await wait(400)
      const st = await pg.evaluate(() => ({ nav: [...document.querySelectorAll('.strip.left [data-nav]')].map((x) => x.dataset.nav).join(), add: !!document.querySelector('.strip.left [data-new-work]'), bots: document.querySelectorAll('.strip.left .bot').length, on: document.querySelectorAll('.strip.left .bot.on').length })); must(st.nav === 'today,all,admin' && st.add && st.bots === 5 && st.on === 1, '아이콘 띠 ' + JSON.stringify(st)); if (shots) await pg.screenshot({ path: join(shots, 'lr-11-아이콘-띠-mid.png') })
      await pg.click('.strip.left > button.ib'); await pg.waitForSelector('.drawer.left.open .sb-list', { timeout: 4000 }); await wait(400); const m = await rail(); must(m.ids.length === 5 && m.listOn === rondo.id && m.sw <= m.cw + 1 && m.admin.b <= 901, '덮여 열린 목록 ' + JSON.stringify(m)); if (shots) await pg.screenshot({ path: join(shots, 'lr-11-덮인-목록-mid.png') })
      await pg.keyboard.press('Escape'); must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await pg.close()

    await check('L7 폰 — 아래 탭 셋 · 프로젝트 탭에 목록 · 찾기 칸은 굴려도 붙어 있다 · 누를 것 44px · 안전영역은 한 번만 · 프로젝트 안에 «대화» 가 보인다 · 관리자 얼굴', async () => {
      const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), ph = await ctx.newPage(), errs = []; ph.setDefaultTimeout(6000); ph.on('pageerror', (e) => errs.push(e.message))
      try {
        await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') }); await ph.goto(base + '/'); await ph.waitForSelector('.tabbar [data-tab="proj"]', { timeout: 10000 }); await until(async () => (await ph.textContent('.tabbar [data-tab="today"]')).includes('5'), '아래 탭에 기다리는 수가 없다'); await ph.tap('.tabbar [data-tab="proj"]'); await ph.waitForSelector('.drawer.left .mrow[data-bot]'); await wait(500)
        const g = () => ph.evaluate(() => { const v = (e) => e.offsetParent, h = (q) => [...document.querySelectorAll(q)].filter(v).map((e) => Math.round(e.getBoundingClientRect().height)), tb = [...document.querySelectorAll('.tabbar')].find(v).getBoundingClientRect(); return { rows: [...document.querySelectorAll('.drawer.left .mrow[data-bot]')].map((x) => x.dataset.bot), small: [...h('.drawer.left .mrow'), ...h('.drawer.left .lfind'), ...h('.drawer.left .sortb'), ...h('.tabbar .tb'), ...h('.drawer.left [data-nav="admin"]')].filter((x) => x < 44), top: Math.round(document.querySelector('.drawer.left .lfind').getBoundingClientRect().top), tb: Math.round(tb.bottom), tt: Math.round(tb.top), vh: innerHeight, old: ['.mcards', '.numrow', '.cx-line', '.cx-strip', '.mcur'].filter((q) => document.querySelector('.drawer.left ' + q)), sw: document.documentElement.scrollWidth, vw: innerWidth } })
        const a = await g(); if (shots) await ph.screenshot({ path: join(shots, 'lr-7-프로젝트-phone.png') }); must(a.rows.length === 5 && !a.rows.includes('orch') && !a.small.length && !a.old.length && a.sw <= a.vw && Math.abs(a.tb - a.vh) <= 1, '폰 목록 ' + JSON.stringify(a))
        await ph.evaluate(() => document.documentElement.style.setProperty('--sab', '34px')); await wait(300); const s = await g(); await ph.evaluate(() => document.documentElement.style.removeProperty('--sab')); await wait(300); must(Math.abs(s.tb - s.vh) <= 1 && a.tt - s.tt >= 32 && a.tt - s.tt <= 36, '안전영역 34px 을 한 번만 세지 않는다 ' + JSON.stringify({ a: a.tt, s: s.tt }))
        await ph.setViewportSize({ width: 390, height: 480 }); await wait(300); const y = await ph.evaluate(async () => { const f = document.querySelector('.drawer.left .lfind'), sc = [...document.querySelectorAll('.drawer.left *')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 20); if (!sc) return null; sc.scrollTop = 999; await new Promise((r) => setTimeout(r, 120)); const r = f.getBoundingClientRect(), o = { top: sc.scrollTop, y: Math.round(r.top), see: r.top >= 0 && !!document.elementFromPoint(r.left + 30, r.top + 20)?.closest('.lfind') }; sc.scrollTop = 0; return o }); must(y && y.top > 0 && y.see, '굴리니 찾기 칸이 따라 올라갔다 ' + JSON.stringify(y)); await ph.setViewportSize({ width: 390, height: 844 }); await wait(200)
        await ph.tap('.drawer.left .sortb'); await ph.waitForSelector('.menu.sortm button'); await wait(300); const sm = await ph.evaluate(() => { const r = document.querySelector('.menu.sortm').getBoundingClientRect(); return { inVw: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, minH: Math.min(...[...document.querySelectorAll('.menu.sortm button')].map((b) => b.getBoundingClientRect().height)) } }); must(sm.inVw && sm.minH >= 44, '폰 정렬 메뉴 ' + JSON.stringify(sm)); await ph.keyboard.press('Escape'); await wait(300)
        await ph.tap('.drawer.left .lfind input'); await ph.keyboard.type('독서'); await wait(300); must(await ph.$('.mfind .mrow.cand'), '아직 시작 안 한 폴더가 안 나온다'); if (shots) await ph.screenshot({ path: join(shots, 'lr-7-찾기-phone.png') }); await ph.keyboard.press('Escape'); await wait(300)
        await ph.tap(`.drawer.left .mrow[data-bot="${cfo.id}"]`); await ph.waitForFunction((id) => location.hash.includes(id), cfo.id, { timeout: 4000 }); await wait(600); const tk = await ph.evaluate(() => { const e = document.querySelector('.pj [data-g="p-talk"]')?.getBoundingClientRect(); return e ? { t: Math.round(e.top), n: document.querySelectorAll('.pj [data-g="p-talk"] [data-sid]').length } : null }); must(tk && tk.t < 500 && tk.n >= 1, '할 일이 없는 프로젝트에서 «대화» 가 화면 밖에 있다 ' + JSON.stringify(tk)); if (shots) await ph.screenshot({ path: join(shots, 'lr-7-프로젝트-안-phone.png') }); await ph.tap('.pj [aria-label="프로젝트 목록"]'); await wait(500); const b = await g(); must(JSON.stringify(b.rows) === JSON.stringify(a.rows), '🔴 LS 폰: 보던 프로젝트가 목록에서 빠졌다 ' + JSON.stringify({ a: a.rows, b: b.rows }))
        await ph.locator('[data-nav="admin"]:visible').first().tap(); await ph.waitForSelector('[data-admin]'); must(!errs.length, '화면 오류 ' + errs.join(' | '))
      } finally { await ctx.close() }
    })
  } finally { host.kill() }
}

// ── 혼자 돌 때 ─────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let red = 0, green = 0, br = null
  try { const { chromium } = await import('playwright-core'); br = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] }) } catch (e) { console.log('(화면 검사를 못 돈다 — 브라우저 없음:', String(e.message ?? e).split('\n')[0], ')'); process.exit(1) }
  try { await leftRail({ br, shots: 'test/tmp', check: async (name, f) => { try { await f(); green++; console.log('✓', name) } catch (e) { red++; console.log('✗', name, '—', String(e.message ?? e).split('\n').slice(0, 4).join(' ')) } } }) } catch (e) { red++; console.log('✗', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')) }
  await br.close()
  console.log(`\n${red ? '🔴' : '✅'} 왼쪽 칸 — ✓ ${green} · ✗ ${red}`); process.exit(red ? 1 : 0)
}
