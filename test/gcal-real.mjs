/**
 * CS · 실제 구글로 한 번 — 임시 볼트의 할 일을 진짜 구글 캘린더에 넣고 옮기고 빼 본다. 자동 검사(`npm run qa`)에는 넣지 않는다.
 *   FOLDERBOT_GCAL_ID=<시험용 캘린더 id> GCAL_ACCOUNT=<계정> node test/gcal-real.mjs
 * GC · 앱이 구글에 직접 잇는 새 길은 `GCAL_VIA=google` 을 더한다. 로그인 창은 `GCAL_LOGIN_ON=<ssh 이름>` 의 브라우저에 뜨고(없으면 이 맥 · `GCAL_LOGIN_FILE` 을 주면 열지 않고 주소만 그 파일에 적는다), 돌아오는 문은 ssh 로 이 맥에 잇는다. «허용» 은 사람이 누른다. 끝나면 로그인을 끊는다.
 * 🔴 시험용 캘린더에서만 돈다 — id 가 없거나 기본 캘린더(primary · 계정 주소)면 멈춘다. 끝에 만든 일정을 모두 지운다.
 * 결과는 앱이 돌려준 값이 아니라 `gog` 로 구글을 따로 읽어 견준다.
 */
import { build } from 'esbuild'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const CAL = process.env.FOLDERBOT_GCAL_ID ?? '', ACC = process.env.GCAL_ACCOUNT ?? ''
if (!/@group\.calendar\.google\.com$/.test(CAL) || !ACC) { console.error('시험용 캘린더 id 와 계정을 주세요 — 기본 캘린더에서는 돌지 않아요'); process.exit(2) }
const tmp = mkdtempSync(join(tmpdir(), 'fb-real-')), root = join(tmp, 'vault'), data = join(tmp, 'data'), dir = join(root, '1. Projects/시험')
mkdirSync(dir, { recursive: true }); mkdirSync(join(root, '0. Inbox')); mkdirSync(data)
writeFileSync(join(tmp, 'e.ts'), `export { DayService } from ${JSON.stringify(join(process.cwd(), 'src/host/day'))}\nexport { rfc3339 } from ${JSON.stringify(join(process.cwd(), 'src/host/gcal'))}\nexport { readTodo } from ${JSON.stringify(join(process.cwd(), 'src/host/todoStore'))}`)
await build({ entryPoints: [join(tmp, 'e.ts')], outfile: join(tmp, 'e.mjs'), bundle: true, platform: 'node', format: 'esm', nodePaths: [join(process.cwd(), 'node_modules')], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" }, logLevel: 'error' })
const { DayService, rfc3339, readTodo } = await import(pathToFileURL(join(tmp, 'e.mjs')).href)

const gog = (...a) => JSON.parse(execFileSync(process.env.FOLDERBOT_GOG_BIN || 'gog', ['calendar', ...a, `--account=${ACC}`, '--json', '--no-input'], { encoding: 'utf8' }) || '{}')
const t = new Date(), day = (n) => { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const D = day(1), ms = (s) => new Date(s).getTime()
const seen = () => (gog('events', CAL, `--from=${rfc3339(day(-1), 0)}`, `--to=${rfc3339(day(10), 0)}`, '--max=50').events ?? []).filter((e) => e.status !== 'cancelled')
const is = (title, d, at, min) => { const e = seen().filter((x) => x.summary === title); return e.length === 1 && ms(e[0].start.dateTime) === ms(rfc3339(d, at)) && ms(e[0].end.dateTime) === ms(rfc3339(d, at + min)) ? e[0] : null }
const md = () => readFileSync(join(dir, 'todo.md'), 'utf8'), row = (s) => readTodo(dir).find((x) => x.title === s)
writeFileSync(join(dir, 'todo.md'), '# 할 일\n\n- [ ] 시험 하나: 넣기 — 약 40분\n- [ ] 시험 둘: 지우기 — 약 25분\n')
let S; const start = () => { S = new DayService({ root, dataDir: data, host: () => 'test', bots: () => [{ id: 'b1', rel: '1. Projects/시험', name: '시험', abs: dir }], inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, log: (m) => console.log('   ·', m) }) }
start()
if (process.env.GCAL_VIA === 'google') {
  const on = process.env.GCAL_LOGIN_ON; await S.gcal.auth.ready; const { url, port } = await S.gcal.login(); let tun
  if (on) { tun = spawn('ssh', ['-N', '-o', 'ExitOnForwardFailure=yes', '-R', `127.0.0.1:${port}:127.0.0.1:${port}`, on], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 2500)); if (tun.exitCode !== null) { console.error('돌아올 문을 그 맥에 못 이었어요'); process.exit(2) } }
  if (process.env.GCAL_LOGIN_FILE) writeFileSync(process.env.GCAL_LOGIN_FILE, url, { mode: 0o600 }); else if (on) execFileSync('ssh', [on, `open '${url}'`]); else execFileSync('open', [url])
  console.log('로그인 창을 띄웠어요 — «허용» 을 기다립니다(10분)'); let v; for (let i = 0; i < 600; i++) { v = S.gcal.view(day(0)); if (v.via === 'google' || v.login?.err) break; await new Promise((r) => setTimeout(r, 1000)) }
  await new Promise((r) => setTimeout(r, 1500)); tun?.kill(); if (v?.via !== 'google') { console.error(`못 이었어요 — ${v?.login?.err ?? '시간이 지났어요'}`); S.gcal.cancelLogin(); process.exit(1) }
  if (S.gcal.view(day(0)).account !== ACC) { console.error('다른 계정으로 로그인했어요 — 끊고 멈춥니다'); await S.gcal.disconnect(); process.exit(1) }
} else S.gcal.connect(ACC)
const go = async () => { S.sync.kick(); await S.sync.idle() }, look = async () => { S.sync.look(); await S.sync.idle() }
const plan = async (s, d, at) => { S.plan('b1', row(s).line, s, d, at); await go() }
const out = []; let bad = 0
const step = async (name, f) => { const t0 = Date.now(); let r; try { r = await f() } catch (e) { r = false; console.log('   !', e.message) } if (!r) bad++; out.push(name); console.log(`${r ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - t0) / 1000).toFixed(1)}초)`) }
try {
  await step('빈 캘린더에서 시작한다', () => seen().length === 0)
  await step('시각을 정하면 구글에 들어간다', async () => { await plan('시험 하나', D, 600); const e = is('시험 하나', D, 600, 40); return e && !e.attendees && row('시험 하나').gcal === e.id && S.sync.mark(row('시험 하나').id) === 'ok' })
  await step('둘째 일도 들어가고 첫째는 그대로다', async () => { await plan('시험 둘', D, 700); return is('시험 둘', D, 700, 25) && seen().length === 2 })
  await step('옮기면 같은 일정이 옮겨진다', async () => { const id = row('시험 하나').gcal; await plan('시험 하나', day(2), 840); return is('시험 하나', day(2), 840, 40)?.id === id })
  await step('숨은 번호가 고친 뒤에도 남는다', () => { const p = is('시험 하나', day(2), 840, 40)?.extendedProperties?.private; return p?.folderbot === '1' && p?.fbid === row('시험 하나').id })
  await step('길이를 바꾸면 끝 시각이 바뀐다', async () => { const x = row('시험 하나'); S.len('b1', x.line, x.title, 90); await go(); return is('시험 하나', day(2), 840, 90) })
  await step('구글에서 옮기면 할 일의 시각이 따라온다', async () => { gog('update', CAL, row('시험 하나').gcal, `--from=${rfc3339(D, 960)}`, `--to=${rfc3339(D, 1020)}`, '--send-updates=none'); await look(); const x = row('시험 하나'); return x.sched === D && x.at === '16:00' && /약 1시간|약 60분/.test(md()) && S.sync.news()[0]?.now?.at === 960 })
  await step('되돌리면 구글도 되돌아온다', async () => { S.undo(row('시험 하나').id); await go(); return is('시험 하나', day(2), 840, 90) && row('시험 하나').at === '14:00' })
  await step('구글에서 지우면 할 일은 남고 시각만 떨어진다', async () => { gog('delete', CAL, row('시험 하나').gcal, '--force', '--send-updates=none'); await look(); const x = row('시험 하나'); return x && !x.at && !x.gcal && seen().length === 1 })
  await step('다시 정하면 새로 들어간다', async () => { await plan('시험 하나', D, 660); return is('시험 하나', D, 660, 90) && seen().length === 2 })
  await step('앱을 껐다 켜도 두 번 넣지 않는다', async () => { S.sync.close(); start(); await look(); return seen().length === 2 })
  await step('장부를 잃어도 짝을 다시 찾는다', async () => { S.sync.close(); rmSync(join(data, 'gcal-links.json')); start(); await look(); return seen().length === 2 && S.sync.mark(row('시험 하나').id) === 'ok' })
  await step('시각을 빼면 구글에서도 빠진다', async () => { await plan('시험 하나', D, null); return seen().length === 1 && !md().includes('시험 하나: 넣기 — 약 90분 <!-- at') })
  await step('할 일을 지우면 구글에서도 빠진다', async () => { const x = row('시험 둘'), ls = md().split('\n'); ls.splice(x.line, 1); writeFileSync(join(dir, 'todo.md'), ls.join('\n')); await go(); await new Promise((r) => setTimeout(r, 10_500)); await go(); return seen().length === 0 })
  if (process.env.GCAL_VIA === 'google') {   // GC · 시간표에서 일정 고치기 — 시험용 캘린더에 `gog` 로 넣은 일정을 앱이 고치고, `gog` 로 따로 읽어 견준다
    const add = (title, at, min, ...more) => { const r = gog('create', CAL, `--summary=${title}`, `--from=${rfc3339(D, at)}`, `--to=${rfc3339(D, at + min)}`, '--send-updates=none', ...more); return (r.event ?? r).id }
    const fail = async (p) => { try { await p; return '' } catch (e) { return e.kind ?? e.message } }
    let id
    await step('캘린더 목록을 읽는다(시험용 · 기본 캘린더가 있다)', async () => { await S.gcal.refresh(day(0)); const c = S.gcal.view(day(0)).cals ?? []; console.log(`   · 캘린더 ${c.length}개 · 켜짐 ${c.filter((x) => x.on).length} · 못 읽음 ${c.filter((x) => x.bad).length}`); return c.some((x) => x.id === CAL && x.write) && c.some((x) => x.primary) })
    await step('한 주를 읽는다 — 고칠 수 있는 것과 보기만 하는 것을 센다(내용은 찍지 않는다)', async () => { S.gcal.show(CAL, true); S.gcal.span(day(0), 7); await S.gcal.refreshSpan(day(0), 7); const v = S.gcal.span(day(0), 7), e = v.days.flatMap((x) => x.events), why = {}; for (const x of e) { const k = x.lock ? x.lock.replace(/«[^»]*»/g, '') : '고칠 수 있음'; why[k] = (why[k] ?? 0) + 1 } console.log('   ·', JSON.stringify(why)); return v.state === 'ok' })
    await step('시간표에서 일정을 옮기고 이름을 바꾼다', async () => { id = add('시험 일정', 600, 50); await S.gcal.edit(CAL, id, { title: '시험 일정', day: D, at: 600, min: 50 }, { title: '시험 일정 고침', day: day(2), at: 690, min: 45 }); return is('시험 일정 고침', day(2), 690, 45)?.id === id && seen().length === 1 })
    await step('구글에서 먼저 바뀐 일정은 덮지 않는다', async () => { gog('update', CAL, id, '--summary=구글에서 바꿈', '--send-updates=none'); const k = await fail(S.gcal.edit(CAL, id, { title: '시험 일정 고침', day: day(2), at: 690, min: 45 }, { title: '덮어씀', day: D, at: 600, min: 30 })); return k === 'stale' && !!is('구글에서 바꿈', day(2), 690, 45) })
    await step('지우고 되살린다 — 같은 일정이 같은 자리에', async () => { await S.gcal.drop(CAL, id, { title: '구글에서 바꿈', day: day(2), at: 690, min: 45 }); const gone = seen().length === 0; await S.gcal.revive(CAL, id); return gone && is('구글에서 바꿈', day(2), 690, 45)?.id === id })
    await step('반복 일정은 앱이 거절한다', async () => { gog('delete', CAL, id, '--force', '--send-updates=none'); add('시험 반복', 540, 30, '--rrule=RRULE:FREQ=DAILY;COUNT=2'); S.gcal.span(D, 1); await S.gcal.refreshSpan(D, 1); const e = S.gcal.span(D, 1).days[0].events.find((x) => x.title === '시험 반복'); return !!e?.lock && (await fail(S.gcal.drop(CAL, e.id, { title: '시험 반복', day: D, at: 540, min: 30 }))) === 'lock' })
  }
} finally {
  S.sync.close()
  for (const e of seen()) { console.log('   치움', e.id); gog('delete', CAL, e.id, '--force', '--send-updates=none') }
  if (process.env.GCAL_VIA === 'google') { await S.gcal.disconnect(); console.log('로그인을 끊었어요') }
  rmSync(tmp, { recursive: true, force: true })
}
console.log(bad ? `FAIL · 실제 구글 ${bad}/${out.length}` : `PASS · 실제 구글 ${out.length}단계`); process.exit(bad ? 1 : 0)
