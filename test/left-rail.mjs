/**
 * ═══ 왼쪽 목록 — 지금 폴더는 위에, 나머지는 아래에 (PL · 2026-12-26 Dave 카드 «이대로 만들기») ══════════════════
 *  앞 판은 A안(2026-11-12) — 요약과 숫자는 목록 아래 한 줄이라는 뼈대는 그대로다.
 *
 *   L1 데스크톱 — 플래너 · 찾기 → 지금 폴더(이름 + 파일) → 사이 선 → 폴더 찾기 → 모든 폴더 → 상황판 한 줄 → 숫자 줄 → 발 · 지금 폴더는 아래 목록의 제자리에도 있고, 거기에 표시가 있다(LS)
 *   L2 숫자 줄 — 숫자가 호스트와 같다 · 0 이면 숫자가 없다 · 칸마다 그 창 · «할 일» 칸은 없다(플래너가 위에 있다)
 *   L3 정렬 단추 하나가 메뉴 셋 + 폴더 현황 · 고르면 저장값 · 같은 단추 · ⎋ · 바깥으로 닫힌다
 *   L4 상황판 한 줄 — 누르면 상황판 창
 *   L5 «내 답을 기다림» 띠 — 없으면 없다 · 생기면 줄마다 [허용]·[답하기] · 넷이면 세 줄 + «외 1 — 상황판에서»
 *   L6 답 대기가 넷이어도, 파일이 많아도 나머지 폴더가 보인다(창 높이 900 · 700) · 파일을 접으면 폴더 줄이 모두 보인다
 *   L8 폴더를 누르면 위 칸이 그 폴더로 바뀐다 · 아래 목록은 줄이 빠지거나 자리를 옮기지 않고 표시만 옮겨 간다(LS) · 찾기 칸도 안 움직인다 · 플래너를 봐도 지금 폴더는 그 자리 · 누르면 돌아온다
 *   L9 파일이 많으면 제 칸 안에서만 굴러간다 · 사이 선을 끌면 높이가 바뀌고 다시 열어도 그대로 · 화살표 키 · 두 번 누르면 처음 높이
 *   L10 폴더 찾기 — 치는 대로 거르고 묶음은 그대로 · ↑ ↓ Enter 로 간다 · Esc 는 지운다 · 아직 시작 안 한 폴더는 아래에 · 없으면 없다고
 *   L11 폴더 목록 접기 — 파일이 그만큼 넓어진다 · 다시 열어도 그대로 · 접힌 채로 찾으면 결과가 서고 고르면 다시 접힌다 · 파일을 닫으면 목록이 돌아온다 · 펴면 앞과 같다
 *   L7 폰 홈 — 플래너 → 띠 → 보던 폴더 → 폴더 찾기 → 모든 폴더(보던 폴더도 제자리에 · LS) · 찾기 칸은 굴려도 붙어 있다 · 바닥에 상황판 한 줄 + 숫자 줄(44px 이상) · 찾는 중에는 접힌다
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
    const s1 = await api(`/bots/${rondo.id}/sessions`, { name: '첫 세션' })
    // 안 읽은 답 하나 — 보지 않는 폴더의 세션이 답을 끝낸다
    const sb = await api(`/bots/${biz.id}/sessions`, { name: '자문 세션' })
    await api(`/sessions/${sb.id}/send`, { text: '안녕' })
    await until(async () => ['done', 'idle'].includes((await api(`/sessions/${sb.id}/chat`)).info.state) && !!(await api(`/sessions/${sb.id}/chat`)).info.lastReplyAt, '스텁 답이 안 끝난다')
    const hostNums = async () => {
      let sess = 0
      for (const b of await api('/bots')) for (const x of await api(`/bots/${b.id}/sessions`)) if (!(!x.adopted && (x.comm || x.exComm || x.channel || x.exChannel || x.routine || x.delegated)) && (x.lastReplyAt ?? 0) > (x.readAt ?? 0)) sess++
      const note = (await api('/notifications')).filter((n) => !n.read).length
      return { sess, note }
    }
    const askPerm = async (botId, name) => { const s = await api(`/bots/${botId}/sessions`, { name }); await api(`/sessions/${s.id}/send`, { text: '승인이 필요한 일 해 줘' }); await until(async () => (await api(`/sessions/${s.id}/chat`)).info.state === 'awaiting_input', `${name} 이 승인 대기가 안 된다`); return s }
    if (!br) return

    const pg = await br.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const perrs = []; pg.on('pageerror', (e) => perrs.push(e.message))
    await pg.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
    await pg.goto(`${base}/#bot=${rondo.id}&s=${s1.id}`)
    await pg.waitForSelector('.composer', { timeout: 10000 })
    await pg.waitForSelector('.side.left .numrow', { timeout: 6000 }); await wait(700)
    const closed = async (sel) => { for (let t = 0; t < 2500; t += 100) { if (!(await pg.$(sel))) return true; await wait(100) } return false }
    const modalTitle = () => pg.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); return m ? `${m.getAttribute('aria-label') ?? ''} ${m.querySelector('.modal-h')?.textContent ?? ''}`.replace(/\s+/g, ' ').trim() : '' })
    const escAll = async () => { for (let i = 0; i < 3 && await pg.$('.modal'); i++) { await pg.keyboard.press('Escape'); await wait(300) } }

    const rail = () => pg.evaluate(() => {
      const sb = document.querySelector('.side.left'); const box = (s) => { const r = sb.querySelector(s)?.getBoundingClientRect(); return r ? { t: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) } : null }
      const l = sb.querySelector('.sb-list'), lr = l.getBoundingClientRect()
      return { nav: [...sb.querySelectorAll('.nav')].map((n) => (n.querySelector('span')?.textContent ?? '').trim()), navB: box('.nav'), band: !!sb.querySelector('.wband'), cur: box('.curf'), files: box('.curf .rfiles .secb'), spl: box('.rspl'), find: box('.lhead'), list: box('.sb-list'), line: box('.cx-line'), nums: box('.numrow'), foot: box('.sb-foot'),
        curId: sb.querySelector('.curf .brow')?.dataset.id, curOn: !!sb.querySelector('.curf .brow.on'), listOn: [...l.querySelectorAll('.brow.on')].map((x) => x.dataset.id).join(), ids: [...l.querySelectorAll('.brow')].map((x) => x.dataset.id ?? x.dataset.rel), seen: [...l.querySelectorAll('.brow')].filter((r) => { const b = r.getBoundingClientRect(); return b.top >= lr.top - 1 && b.bottom <= lr.bottom + 1 }).length, secs: [...l.querySelectorAll('.secl')].map((x) => x.textContent), kb: l.querySelector('.kb')?.dataset.id ?? l.querySelector('.kb')?.dataset.rel ?? null, scroll: l.scrollTop,
        cells: [...sb.querySelectorAll('.numrow .ncell .l')].map((x) => x.textContent), sbH: Math.round(sb.getBoundingClientRect().height), sw: sb.scrollWidth, cw: sb.clientWidth, docSw: document.documentElement.scrollWidth, vw: innerWidth }
    })
    const toFolder = (id) => pg.click(`.side.left .brow[data-id="${id}"]`)

    await check('L1 데스크톱 — 플래너 · 찾기 → 지금 폴더 → 사이 선 → 폴더 찾기 → 모든 폴더 → 상황판 한 줄 → 숫자 줄 → 발', async () => {
      const o = await rail()
      must(JSON.stringify(o.nav) === JSON.stringify(['플래너', '찾기']), '맨 위 줄 ' + JSON.stringify(o.nav))
      must(!o.band, '기다리는 세션이 없는데 띠가 섰다')
      must(o.cur && o.spl && o.navB.t < o.cur.t && o.cur.b <= o.spl.t + 1 && o.spl.b <= o.find.t + 1 && o.find.b <= o.list.t + 1 && o.list.b <= o.line.t + 1 && o.line.b <= o.nums.t + 1 && o.nums.b <= o.foot.t + 1, '순서 ' + JSON.stringify(o))
      must(o.curId === rondo.id && o.curOn, '지금 폴더가 위에 없다 ' + JSON.stringify({ cur: o.curId, on: o.curOn }))
      must(o.ids.length === 5 && o.ids.filter((x) => x === rondo.id).length === 1 && o.listOn === rondo.id, '🔴 LS: 지금 폴더가 아래 목록에서 빠졌거나 표시가 없다 ' + JSON.stringify({ ids: o.ids, on: o.listOn }))
      // PO · 오케스트레이터 줄과 «세션» 칸은 플래너로 들어갔다
      must(JSON.stringify(o.cells) === JSON.stringify(['알림', '루틴', '설정']), '숫자 줄 칸 ' + JSON.stringify(o.cells))
      must(o.sw <= o.cw + 1 && o.docSw <= o.vw, '가로 넘침 ' + JSON.stringify(o))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-1-평소-desktop.png') })
    })

    await check('L2 숫자 줄 — 숫자가 호스트와 같다 · 0 이면 숫자가 없다 · 칸마다 그 창이 열린다', async () => {
      const h = await hostNums()
      must(h.sess === 1 && h.note >= 1, '검사 전제 — 안 읽은 세션 1 · 알림 1 이상이어야 한다 ' + JSON.stringify(h))
      const ui = () => pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('.side.left .numrow .ncell')].map((c) => [c.querySelector('.l').textContent, { n: c.querySelector('.v b')?.textContent ?? null, icon: !!c.querySelector('.v svg'), h: Math.round(c.getBoundingClientRect().height), aria: c.getAttribute('aria-label') }])))
      await until(async () => { const u = await ui(); return !u['세션'] && u['알림'].n === String(h.note) && !u['할 일'] }, '숫자가 호스트와 다르다 ' + JSON.stringify({ h, ui: await ui() }))
      const u = await ui()
      must(u['루틴'].n === null && u['루틴'].icon && u['설정'].n === null && u['설정'].icon, '0 인 칸에 숫자가 섰다 ' + JSON.stringify(u))
      must(u['루틴'].aria === '루틴', '읽어 주는 이름 ' + JSON.stringify(u))
      for (const [cls, title] of [['t-note', '알림'], ['t-rt', '루틴'], ['t-set', '설정']]) {
        await pg.click(`.side.left .numrow .${cls}`); await pg.waitForSelector('.modal', { timeout: 4000 }); await wait(350)
        const t = await modalTitle(); await escAll(); const shut = await closed('.modal')
        must(t.includes(title), `«${title}» 칸이 다른 창을 열었다 — ${t}`)
        must(shut, `«${title}» 창이 안 닫힌다`)
      }
    })

    await check('L3 정렬 단추 하나가 메뉴 셋 + 폴더 현황 · 고르면 저장값 · 같은 단추 · ⎋ · 바깥으로 닫힌다', async () => {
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
      await pg.click(btn); await pg.waitForSelector('.menu.sortm'); await wait(200); const lf = await pg.textContent('.menu.sortm .lf'); must(/폴더 현황 · 5개/.test(lf), '«폴더 현황» 의 수 ' + lf)
      await pg.click('.menu.sortm .lf'); await pg.waitForSelector('.modal.fsheet', { timeout: 3000 }); await wait(250)
      await escAll(); must(await closed('.modal'), '폴더 현황이 안 닫힌다')
    })

    await check('L4 상황판 한 줄 — 누르면 상황판 창', async () => {
      const t = await pg.evaluate(() => { const l = document.querySelector('.side.left .cx-line'); return l ? { b: l.querySelector('b')?.textContent, s: l.querySelector('.s')?.textContent, h: Math.round(l.getBoundingClientRect().height) } : null })
      must(t && t.b === '상황판' && t.s && t.h <= 36, '상황판 한 줄 ' + JSON.stringify(t))
      await pg.click('.side.left .cx-line'); await pg.waitForSelector('.modal.cx', { timeout: 4000 }); await wait(300)
      must((await modalTitle()).includes('상황판'), '상황판 창이 아니다')
      await escAll(); must(await closed('.modal'), '상황판이 안 닫힌다')
    })

    await check('L5 «내 답을 기다림» 띠 — 없으면 없다 · 생기면 줄마다 [허용]·[답하기] · 넷이면 세 줄 + «외 1 — 상황판에서»', async () => {
      must(!(await pg.$('.side.left .wband')), '기다림이 없는데 띠가 있다')
      const w1 = await askPerm(cfo.id, '승인 하나'); const w2 = await askPerm(hack.id, '승인 둘')
      await pg.waitForSelector('.side.left .wband .cx-it', { timeout: 6000 })
      const band = () => pg.evaluate(() => { const b = document.querySelector('.side.left .wband'); if (!b) return null; const top = (s) => document.querySelector('.side.left ' + s)?.getBoundingClientRect().top ?? -1
        return { n: b.querySelector('.cx-gl .c')?.textContent, head: (b.querySelector('.cx-gl')?.firstChild?.textContent ?? ''), rows: [...b.querySelectorAll('.cx-it')].map((r) => ({ sid: r.dataset.sid, f: r.querySelector('.cx-f .fo')?.textContent, allow: !!r.querySelector('.cx-allow'), reply: !!r.querySelector('.cx-reply') })), more: b.querySelector('.cx-more')?.textContent ?? null, bt: Math.round(b.getBoundingClientRect().top), navB: Math.round([...document.querySelectorAll('.side.left .nav')].pop().getBoundingClientRect().bottom), headT: Math.round(top('.curf')), bb: Math.round(b.getBoundingClientRect().bottom) } })
      await until(async () => (await band())?.rows.length === 2, '띠에 두 줄이 안 선다 ' + JSON.stringify(await band()))
      const b2 = await band()
      must(b2.n === '2' && b2.head === '내 답 기다림' && b2.rows.every((r) => r.allow && r.reply) && !b2.more, '띠 두 줄 ' + JSON.stringify(b2))
      must(b2.bt >= b2.navB && b2.bb <= b2.headT + 1, '띠가 찾기와 지금 폴더 사이에 없다 ' + JSON.stringify(b2))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-5-답-대기-둘-desktop.png') })
      // [허용] — 그 줄이 빠진다
      await pg.click(`.side.left .wband .cx-it[data-sid="${w1.id}"] .cx-allow`)
      await until(async () => { const b = await band(); return !!b && b.rows.length === 1 && b.rows[0].sid === w2.id }, '허용한 줄이 안 빠진다 ' + JSON.stringify(await band()))
      // [답하기] — 그 세션으로 간다
      await pg.click(`.side.left .wband .cx-it[data-sid="${w2.id}"] .cx-reply`)
      await pg.waitForFunction((sid) => location.hash.includes(sid), w2.id, { timeout: 4000 })
      // 넷이면 세 줄 + «외 1»
      await askPerm(cfo.id, '승인 셋'); await askPerm(biz.id, '승인 넷'); await askPerm(rondo.id, '승인 다섯')
      await until(async () => { const b = await band(); return !!b && b.rows.length === 3 && b.n === '4' && /외 1 — 상황판에서/.test(b.more ?? '') }, '세 줄 + «외 1» 이 안 선다 ' + JSON.stringify(await band()))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-5-답-대기-넷-desktop.png') })
      await pg.click('.side.left .wband .cx-more'); await pg.waitForSelector('.modal.cx', { timeout: 4000 }); await wait(300)
      await escAll(); must(await closed('.modal'), '상황판이 안 닫힌다')
    })

    await check('L6 답 대기가 넷이어도, 파일이 많아도 나머지 폴더가 보인다(창 높이 900 · 700) · 파일을 접으면 폴더 줄이 모두 보인다', async () => {
      await toFolder(rondo.id); await pg.waitForSelector('.curf .rfiles .trow'); await wait(500)
      const a = await rail(); must(a.list.h >= 250 && a.seen >= 4 && a.foot.b <= 901, '900 — 나머지 폴더 자리 ' + JSON.stringify(a))
      await pg.setViewportSize({ width: 1440, height: 700 }); await wait(300)
      const b = await rail(); must(b.list.h >= 166 && b.seen >= 2 && b.foot.b <= 701 && b.foot.h >= a.foot.h - 1, '700 — 나머지 폴더 자리 ' + JSON.stringify(b))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-6-낮은-창-desktop.png') })
      await pg.setViewportSize({ width: 1440, height: 900 }); await wait(200)
      await pg.click('.rfiles button.sech'); await wait(300)
      const c = await rail(); must(c.list.h >= c.sbH * 0.4 && c.seen === c.ids.length && c.ids.length === 5, '파일을 접었는데 폴더가 다 안 보인다 ' + JSON.stringify(c))
      await pg.click('.rfiles button.sech'); await wait(300)
    })

    await check('L8 폴더를 누르면 위 칸이 바뀌고 아래 목록은 그대로(표시만 옮겨 간다) · 아래 칸은 안 움직인다 · 플래너를 봐도 지금 폴더는 그 자리', async () => {
      await toFolder(rondo.id); await wait(500); const a = await rail()
      await toFolder(cfo.id); await pg.waitForFunction((id) => location.hash.includes(id), cfo.id, { timeout: 4000 }); await wait(500); const b = await rail()
      must(b.curId === cfo.id && b.listOn === cfo.id, '위 칸이나 목록의 표시가 안 옮겨 갔다 ' + JSON.stringify(b))
      must(JSON.stringify(b.ids) === JSON.stringify(a.ids) && b.ids.includes(cfo.id), '🔴 LS: 폴더를 눌렀더니 목록의 줄이 빠지거나 자리를 옮겼다 ' + JSON.stringify({ a: a.ids, b: b.ids }))
      must(b.find.t === a.find.t && b.list.t === a.list.t && b.cur.h === a.cur.h, '파일이 적은 폴더로 옮기니 아래 칸이 움직였다 ' + JSON.stringify({ a: [a.cur, a.find, a.list], b: [b.cur, b.find, b.list] }))
      await toFolder(rondo.id); await wait(500); const c = await rail(); must(JSON.stringify(c.ids) === JSON.stringify(a.ids), '돌아왔더니 목록이 달라졌다 ' + JSON.stringify({ a: a.ids, c: c.ids }))
      await pg.click('.side.left .td-nav'); await pg.waitForSelector('.pl-cols', { timeout: 4000 }); await wait(500); const d = await rail()
      must(d.curId === rondo.id && !d.curOn && !d.listOn && d.list.t === a.list.t && JSON.stringify(d.ids) === JSON.stringify(a.ids), '플래너를 열었더니 왼쪽 목록이 바뀌었다 ' + JSON.stringify(d))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-8-플래너-desktop.png') })
      await pg.click('.curf .brow'); await pg.waitForSelector('.composer', { timeout: 4000 }); must((await rail()).curOn, '지금 폴더를 눌러도 안 돌아온다')
    })

    await check('L9 파일은 제 칸 안에서만 굴러간다 · 사이 선을 끌면 높이가 바뀌고 다시 열어도 그대로 · 화살표 · 두 번 누르면 처음 높이', async () => {
      await wait(400); const f = await pg.evaluate(() => { const e = document.querySelector('.curf .rfiles .secb'), l = document.querySelector('.side.left .sb-list'); const y = l.scrollTop; e.scrollTop = 200; return { over: e.scrollHeight > e.clientHeight + 40, top: e.scrollTop, moved: l.scrollTop !== y } }); must(f.over && f.top === 200 && !f.moved, '파일 칸이 따로 안 굴러간다 ' + JSON.stringify(f))
      const h = async () => (await rail()).cur.h, h0 = await h()
      const r = await pg.locator('.rspl').boundingBox(); await pg.mouse.move(r.x + 60, r.y + 4); await pg.mouse.down(); await pg.mouse.move(r.x + 60, r.y - 26, { steps: 6 }); await pg.mouse.up(); await wait(200)
      const h1 = await h(); must(Math.abs(h0 - h1 - 30) <= 4, '끈 만큼 안 줄었다 ' + JSON.stringify({ h0, h1 }))
      await pg.reload(); await pg.waitForSelector('.curf .rfiles .trow'); await wait(500); must(Math.abs(await h() - h1) <= 1, '다시 열었더니 높이가 달라졌다 ' + JSON.stringify({ h1, now: await h() }))
      await pg.focus('.rspl'); await pg.keyboard.press('ArrowUp'); await wait(100); must(h1 - await h() === 24, '화살표로 안 줄어든다 ' + await h())
      await pg.dblclick('.rspl'); await wait(200); must(Math.abs(await h() - h0) <= 1, '두 번 눌러도 처음 높이가 아니다 ' + JSON.stringify({ h0, now: await h() }))
    })

    await check('L10 폴더 찾기 — 치는 대로 거르고 묶음은 그대로 · ↑ ↓ Enter 로 간다 · Esc 는 지운다 · 아직 시작 안 한 폴더는 아래에', async () => {
      const inp = '.side.left .lfind input'
      await pg.click(inp); await pg.keyboard.type('재무'); await wait(250)
      let o = await rail(); must(o.ids.length === 1 && o.ids[0] === cfo.id && o.kb === cfo.id && o.secs.length === 1, '«재무» 로 안 걸러진다 ' + JSON.stringify(o))
      await pg.keyboard.press('Escape'); await wait(200); o = await rail(); must(o.ids.length === 5 && await pg.inputValue(inp) === '', 'Esc 로 안 지워진다 ' + JSON.stringify(o.ids))
      await pg.keyboard.type('제'); await wait(250); o = await rail(); must(o.ids.includes(rondo.id) && o.ids.includes(hack.id), '지금 폴더도 찾기에는 나와야 한다 ' + JSON.stringify(o.ids))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-10-찾기-desktop.png') })
      const was = o.kb; await pg.keyboard.press('ArrowDown'); await wait(120); o = await rail(); must(o.kb && o.kb !== was, '↓ 로 안 움직인다 ' + JSON.stringify({ was, now: o.kb }))
      const to = o.kb === rondo.id ? (await pg.keyboard.press('ArrowDown'), await wait(120), (await rail()).kb) : o.kb
      await pg.keyboard.press('Enter'); await pg.waitForFunction((id) => location.hash.includes(id), to, { timeout: 4000 }); await wait(300); o = await rail(); must(o.curId === to && await pg.inputValue(inp) === '' && o.ids.length === 5, 'Enter 로 안 간다 ' + JSON.stringify(o))
      await pg.click(inp); await pg.keyboard.type('독서'); await wait(250); o = await rail(); must(o.ids.length === 1 && o.ids[0] === '3. Area/모임_독서' && o.secs[0] === '아직 시작 안 한 폴더' && o.kb === '3. Area/모임_독서', '아직 시작 안 한 폴더가 안 나온다 ' + JSON.stringify(o))
      await pg.keyboard.press('Escape'); await pg.keyboard.type('없는이름zz'); await wait(250); must(await pg.$('.side.left .rnohit'), '없을 때 말이 없다'); await pg.keyboard.press('Escape')
      must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await check('L11 폴더 목록 접기 — 파일이 그만큼 넓어진다 · 다시 열어도 그대로 · 접힌 채로 찾기 · 파일을 닫으면 목록이 돌아온다 · 펴면 앞과 같다', async () => {
      const b = '.side.left .lfoldb', inp = '.side.left .lfind input', vis = () => pg.isVisible('.side.left .sb-list'), exp = () => pg.getAttribute(b, 'aria-expanded')
      await toFolder(rondo.id).catch(() => {}); await pg.waitForSelector('.curf .rfiles .trow'); await wait(400)
      must(await pg.$(b), '접기 단추가 없다'); const a = await rail(); must(await exp() === 'true', '펴진 채가 처음이 아니다')
      if (shots) await pg.screenshot({ path: join(shots, 'lr-11-접기-전-desktop.png') })
      await pg.click(b); await wait(250); const f = await rail()
      must(!(await vis()) && await exp() === 'false', '안 접혔다')
      must(f.files.h - a.files.h >= a.list.h - 2 && f.find.b <= f.line.t + 1 && f.line.t === a.line.t && f.foot.b === a.foot.b, '목록이 비운 만큼 파일이 안 넓어졌다 ' + JSON.stringify({ a: [a.files, a.list, a.line], f: [f.files, f.find, f.line] }))
      must(f.sw <= f.cw + 1, '가로 넘침 ' + JSON.stringify(f))
      if (shots) await pg.screenshot({ path: join(shots, 'lr-11-접은-뒤-desktop.png') })
      await pg.setViewportSize({ width: 1440, height: 700 }); await wait(250); const lo = await rail(); must(lo.foot.b <= 701 && lo.files.h > 60, '낮은 창에서 넘친다 ' + JSON.stringify(lo)); await pg.setViewportSize({ width: 1440, height: 900 })
      await pg.reload(); await pg.waitForSelector('.curf .rfiles .trow'); await wait(500); must(!(await vis()) && (await rail()).files.h === f.files.h, '다시 열었더니 펴졌다')
      // 중간 폭 — 왼쪽 목록이 서랍으로 덮여 열려도 같다
      await pg.setViewportSize({ width: 1000, height: 900 }); await pg.waitForSelector('.strip.left'); await wait(300)
      { const st = await pg.$$eval('.strip.left .bot', (l) => l.map((x) => `${x.querySelector('.fly b')?.textContent}${x.classList.contains('cur') ? '*' : ''}`)); if (shots) await pg.screenshot({ path: join(shots, 'lr-11-아이콘-띠-mid.png') }); must(st.length === 6 && st[0].endsWith('*') && st.slice(1).filter((x) => x === st[0].slice(0, -1)).length === 1, '🔴 LS: 아이콘 띠에서 지금 폴더가 목록에서 빠졌다 ' + JSON.stringify(st)) }
      await pg.click('.strip.left > button.ib'); await pg.waitForSelector('.drawer.left.open .lfoldb', { timeout: 4000 }); await wait(400)
      { const m = await rail(); must(!(await vis()) && m.files.h > 300 && m.sw <= m.cw + 1, '중간 폭 서랍에서 안 접혔다 ' + JSON.stringify(m)); if (shots) await pg.screenshot({ path: join(shots, 'lr-11-접은-뒤-mid.png') }) }
      await pg.keyboard.press('Escape'); await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForSelector('.side.left .lfoldb'); await wait(400)
      // 접힌 채로 찾기 — 결과가 서고, 고르면 가고 다시 접힌다
      await pg.click(inp); await pg.keyboard.type('재무'); await wait(250); must(await vis() && (await rail()).ids[0] === cfo.id, '접힌 채로 찾으니 결과가 안 보인다')
      await pg.keyboard.press('Enter'); await pg.waitForFunction((id) => location.hash.includes(id), cfo.id, { timeout: 4000 }); await wait(400); must(!(await vis()) && (await rail()).curId === cfo.id, '고른 뒤에 다시 안 접힌다')
      await pg.click(inp); await pg.keyboard.type('Rondo'); await wait(250); await pg.keyboard.press('Enter'); await pg.waitForFunction((id) => location.hash.includes(id), rondo.id, { timeout: 4000 }); await wait(400)
      // 파일을 닫으면 목록이 돌아온다(왼쪽이 비지 않게) · 파일을 펴면 다시 접힌 채
      await pg.click('.rfiles button.sech'); await wait(250); must(await vis() && !(await pg.$(b)), '파일까지 닫으니 왼쪽이 비었다'); await pg.click('.rfiles button.sech'); await wait(250); must(!(await vis()), '파일을 다시 폈는데 접힌 것을 잊었다')
      await pg.focus(b); await pg.keyboard.press('Enter'); await wait(250); const z = await rail()
      must(await vis() && z.list.t === a.list.t && z.list.h === a.list.h && z.files.h === a.files.h && JSON.stringify(z.ids) === JSON.stringify(a.ids), '펴도 앞과 다르다 ' + JSON.stringify({ a: [a.list, a.files], z: [z.list, z.files] }))
      must(!perrs.length, '화면 오류 ' + perrs.join(' | '))
    })
    await pg.close()

    await check('L7 폰 홈 — 플래너 → 띠 → 보던 폴더 → 폴더 찾기 → 모든 폴더(보던 폴더도 제자리에 · LS) · 찾기 칸은 굴려도 붙어 있다 · 바닥에 상황판 한 줄 + 숫자 줄 · 찾는 중에는 접힌다', async () => {
      const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
      const ph = await ctx.newPage(); const errs = []; ph.on('pageerror', (e) => errs.push(e.message))
      try {
        await ph.addInitScript(() => { localStorage.setItem('folderbot:token', 'x'); localStorage.setItem('fb:theme', 'dark') })
        await ph.goto(base + '/'); await ph.waitForSelector('.mhome .numrow', { timeout: 10000 }); await ph.waitForSelector('.mhome .wband .cx-it', { timeout: 6000 }); await wait(600)
        const g = () => ph.evaluate(() => {
          const h = document.querySelector('.mhome'); const top = (s) => h.querySelector(s)?.getBoundingClientRect().top ?? -1; const bot = (s) => h.querySelector(s)?.getBoundingClientRect().bottom ?? -1
          const mb = h.querySelector('.mbar').getBoundingClientRect(); const rows = [...h.querySelectorAll('.mscroll .mrow')]
          const cells = [...h.querySelectorAll('.numrow .ncell')].map((c) => { const r = c.getBoundingClientRect(); return { l: c.querySelector('.l').textContent, w: Math.round(r.width), h: Math.round(r.height) } })
          const bandBtn = [...h.querySelectorAll('.wband .cx-a .btn')].map((b) => Math.round(b.getBoundingClientRect().height)); const bandRow = [...h.querySelectorAll('.wband .cx-it')].map((b) => Math.round(b.getBoundingClientRect().height))
          return { plan: top('.mplan'), band: top('.wband'), cur: top('.mcur .mrow'), find: top('.mfbar'), firstRow: [...h.querySelectorAll('.mscroll .mrow')].find((x) => !x.closest('.mcur'))?.getBoundingClientRect().top ?? -1, seen: rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= 0 && b.bottom <= mb.top }).length, rows: rows.length,
            line: top('.mbar .cx-line'), nums: top('.mbar .numrow'), barB: Math.round(bot('.mbar')), barT: Math.round(top('.mbar')), findH: Math.round(h.querySelector('.mfbar .lfind').getBoundingClientRect().height), vh: innerHeight, cells, bandBtn, bandRow, sortH: Math.round(h.querySelector('.sortb').getBoundingClientRect().height),
            old: ['.mcards', '.rtline', '.sortbar', '.ustrip', '.cx-fold'].filter((q) => h.querySelector(q)), sw: document.documentElement.scrollWidth, vw: innerWidth }
        })
        const a = await g()
        if (shots) await ph.screenshot({ path: join(shots, 'lr-7-홈-phone.png') })
        must(a.plan > 0 && a.plan < a.band && a.band < a.cur && a.cur < a.find && a.find < a.firstRow, '순서 ' + JSON.stringify(a))
        must(a.seen >= 2 && a.rows === 6 && a.firstRow < a.barT, '첫 화면에 보이는 봇 줄 ' + JSON.stringify({ seen: a.seen, rows: a.rows }))
        must(a.line > 0 && a.line < a.nums && Math.abs(a.barB - a.vh) <= 1, '바닥 묶음 ' + JSON.stringify(a))
        must(JSON.stringify(a.cells.map((c) => c.l).slice(0, 4)) === JSON.stringify(['세션', '알림', '플래너', '루틴']) && a.cells.every((c) => c.h >= 44 && c.w >= 44) && !a.cells.some((c) => c.l === '설정'), '숫자 줄 칸(폰의 설정은 머리줄 ⚙ 가 연다) ' + JSON.stringify(a.cells))
        must(a.bandRow.every((x) => x >= 44) && a.bandBtn.every((x) => x >= 32) && a.sortH >= 44 && a.findH >= 44, '손가락 크기 — 띠 줄 44 · 줄 안 단추 32 · 정렬 · 찾기 44 ' + JSON.stringify({ findH: a.findH, bandRow: a.bandRow, bandBtn: a.bandBtn, sortH: a.sortH }))
        must(!a.old.length && a.sw <= a.vw, '옛 것이 남았거나 가로 넘침 ' + JSON.stringify(a))
        // 굴려도 찾기 칸은 위에 붙어 있다
        { const y = await ph.evaluate(async () => { const s = document.querySelector('.mhome .mscroll'); s.scrollTop = 9999; await new Promise((r) => setTimeout(r, 100)); const r = { top: s.scrollTop, gap: Math.round(document.querySelector('.mfbar').getBoundingClientRect().top - s.getBoundingClientRect().top), find: document.querySelector('.mfbar').offsetTop }; s.scrollTop = 0; return r }); must(y.top > 0 && (y.gap === 0 || y.top < y.find), '굴리니 찾기 칸이 따라 올라갔다 ' + JSON.stringify(y)) }
        // 안전영역은 한 번만 — 바닥 묶음이 품는다
        await ph.evaluate(() => document.documentElement.style.setProperty('--sab', '34px')); await wait(300)
        const s = await g(); await ph.evaluate(() => document.documentElement.style.removeProperty('--sab')); await wait(300)
        must(Math.abs(s.barB - s.vh) <= 1 && (a.barT - s.barT) >= 32 && (a.barT - s.barT) <= 36, '안전영역 34px 을 한 번만 세지 않는다 ' + JSON.stringify({ a: a.barT, s: s.barT, barB: s.barB }))
        // 정렬 메뉴(폰)
        await ph.click('.mhome .mfbar .sortb'); await ph.waitForSelector('.menu.sortm button', { timeout: 3000 }); await wait(300)
        const sm = await ph.evaluate(() => { const r = document.querySelector('.menu.sortm').getBoundingClientRect(); return { inVw: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, minH: Math.min(...[...document.querySelectorAll('.menu.sortm button')].map((b) => b.getBoundingClientRect().height)) } })
        must(sm.inVw && sm.minH >= 44, '폰 정렬 메뉴 ' + JSON.stringify(sm))
        if (shots) await ph.screenshot({ path: join(shots, 'lr-7-정렬-phone.png') })
        await ph.keyboard.press('Escape'); await wait(300)
        // 숫자 칸 → 창
        await ph.click('.mhome .numrow .t-note'); await ph.waitForSelector('.modal', { timeout: 4000 }); await wait(300)
        await ph.keyboard.press('Escape'); await wait(400)
        // 찾는 중에는 바닥 묶음 · 띠 · 보던 폴더가 접히고, 같은 칸에 그대로 친다
        await ph.tap('.mhome .mfbar input'); await wait(400)
        const f = await ph.evaluate(() => ({ left: ['.mbar', '.wband', '.mcur', '.mplan'].filter((q) => document.querySelector('.mhome ' + q)), focus: document.activeElement?.closest('.mfbar') !== null, top: Math.round(document.querySelector('.mfbar').getBoundingClientRect().top) }))
        must(!f.left.length && f.focus && f.top < 120, '찾는 중인데 남은 것이 있거나 초점을 잃었다 ' + JSON.stringify(f))
        await ph.keyboard.type('독서'); await wait(300); must(await ph.$('.mfind .mrow.cand'), '폰 — 아직 시작 안 한 폴더가 안 나온다')
        if (shots) await ph.screenshot({ path: join(shots, 'lr-7-찾기-phone.png') })
        await ph.keyboard.press('Escape'); await wait(300); must(await ph.$('.mhome .mcur'), 'Esc 로 홈이 안 돌아온다')
        // LS · 폴더에 들어갔다 홈으로 나오면 «보던 폴더» 에 서고, 아래 목록에서도 제자리에 그대로 있다
        { const ids = () => ph.evaluate(() => ({ cur: document.querySelector('.mhome .mcur .mrow')?.dataset.bot, list: [...document.querySelectorAll('.mhome .mscroll .mrow')].filter((x) => !x.closest('.mcur')).map((x) => x.dataset.bot) })), l0 = await ids()
          await ph.locator(`.mhome .mscroll > div:not(.mhead) .mrow[data-bot="${cfo.id}"]`).click(); await ph.waitForFunction((id) => location.hash.includes(id), cfo.id, { timeout: 4000 }); await wait(500); await ph.click('.chat-hdr .rb'); await ph.waitForSelector('.mhome .mcur .mrow', { timeout: 4000 }); await wait(500)
          const l1 = await ids(); if (shots) await ph.screenshot({ path: join(shots, 'lr-7-보던-폴더-phone.png') })
          must(l1.cur === cfo.id && l1.list.length === 5 && l1.list.includes(cfo.id) && JSON.stringify(l1.list) === JSON.stringify(l0.list), '🔴 LS 폰: 보던 폴더가 아래 목록에서 빠졌다 ' + JSON.stringify({ l0, l1 })) }
        must(!errs.length, '화면 오류 ' + errs.join(' | '))
      } finally { await ctx.close() }
    })
  } finally { host.kill() }
}

// ── 혼자 돌 때 ─────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let red = 0, green = 0, br = null
  try { const { chromium } = await import('playwright-core'); br = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] }) } catch (e) { console.log('(화면 검사를 못 돈다 — 브라우저 없음:', String(e.message ?? e).split('\n')[0], ')'); process.exit(1) }
  try { await leftRail({ br, shots: 'test/tmp', check: async (name, f) => { try { await f(); green++; console.log('✓', name) } catch (e) { red++; console.log('✗', name, '—', String(e.message ?? e).split('\n')[0]) } } }) } catch (e) { red++; console.log('✗', String(e.stack ?? e).split('\n').slice(0, 3).join(' ')) }
  await br.close()
  console.log(`\n${red ? '🔴' : '✅'} 왼쪽 목록 — ✓ ${green} · ✗ ${red}`); process.exit(red ? 1 : 0)
}
