import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDays } from '../../src/core/day'
import { ymd } from '../../src/core/due'
import { GoogleAuth, MemSecrets } from '../../src/host/gauth'
import { Gcal, rfc3339 } from '../../src/host/gcal'
// @ts-expect-error 화면 검사와 함께 쓰는 순수 js
import { FakeApi } from '../fixtures/fake-google-api.mjs'

/** GC · 구글에 직접 잇기 — 로그인 · 여러 캘린더 · 일정 고치기. 구글만 가짜다 */
const BASE = 'http://127.0.0.1:9', day = ymd(new Date())
/* eslint-disable @typescript-eslint/no-explicit-any */
let dataDir: string, api: any, sec: MemSecrets, auth: GoogleAuth, g: Gcal, clock: number, logs: string[], changed: number
const make = () => { auth = new GoogleAuth({ dataDir, secrets: sec, fetch: api.fetch as typeof fetch, base: BASE, client: { id: 'test-client', secret: 'test-secret' }, now: () => clock }); g = new Gcal({ dataDir, changed: () => { changed++ }, log: (m) => logs.push(m), bin: () => null, auth, now: () => clock }) }
beforeEach(() => { dataDir = mkdtempSync(join(tmpdir(), 'fb-gc-')); clock = Date.now(); api = new FakeApi(() => clock); sec = new MemSecrets(); logs = []; changed = 0; make() })
afterEach(() => auth.cancel())
/** 브라우저 노릇 — 로그인 주소를 열고, 구글이 돌려보낸 주소를 준다 */
const consent = async (url: string) => (await api.fetch(url)).headers.get('location')!
const login = async () => { const l = await g.login(); const r = await fetch(await consent(l.url)); return { l, r, text: await r.text() } }
const ev = (cal: string, id: string, from: number, min: number, more: object = {}) => api.put(cal, { id, summary: id, start: { dateTime: rfc3339(day, from) }, end: { dateTime: rfc3339(day, from + min) }, ...more })
const seen = async () => { await g.refresh(day); return g.view(day, clock) }
const one = async (id: string) => (await seen()).events.find((e) => e.id === id)!

describe('GC · Akiflow 가 넣은 복사본', () => {
  const AK = 'Created by <a href="https://akiflow.com/?utm_source=calendar">Akiflow</a>'
  it('일정에서 빼고, 제목의 🤖 로는 고르지 않는다 · 설명은 들이지 않는다', async () => {
    await login(); ev('me@example.com', 'copy', 600, 30, { description: AK }); ev('me@example.com', '🤖 CCAF 응시 블록', 660, 30, { description: '비밀 메모' }); ev('me@example.com', 'talk', 720, 30, { description: `회의 — ${AK} 얘기` })
    const v = await seen(); expect(v.events.map((e) => e.id)).toEqual(expect.arrayContaining(['🤖 CCAF 응시 블록', 'talk'])); expect(v.events.some((e) => e.id === 'copy')).toBe(false); expect(JSON.stringify(v)).not.toContain('비밀 메모')
    await g.refreshSpan(day, 7); expect(JSON.stringify(g.span(day, 7))).not.toMatch(/copy|비밀 메모/)
  })
})

describe('GC · 로그인', () => {
  it('브라우저에서 허용하면 이어지고, 열쇠는 파일 · 로그 · 화면 어디에도 없다', async () => {
    expect(g.view(day).state).toBe('off')
    const { l, r, text } = await login()
    expect(new URL(l.url).searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:${l.port}`); expect(r.status).toBe(200); expect(text).toContain('이었어요')
    expect(g.on).toBe(true); const v = await seen(); expect([v.state, v.account, v.via]).toEqual(['ok', 'me@example.com', 'google'])
    const key = (await sec.get('refresh'))!; expect(key).toMatch(/^1\/\/r/)
    const files = readdirSync(dataDir).map((f) => readFileSync(join(dataDir, f), 'utf8')).join('\n'); for (const s of [key, 'ya29', 'test-secret']) for (const t of [files, logs.join('\n'), JSON.stringify(v), text, JSON.stringify(l).replace('test-client', '')]) expect(t).not.toContain(s)
  })
  it('앱을 껐다 켜도 이어져 있고, 짧은 열쇠가 다 되면 새로 받는다', async () => {
    await login(); make(); expect((await seen()).state).toBe('ok'); const n = () => api.reqs.filter((r: { path: string }) => r.path === '/token').length, was = n()
    clock += 30 * 60_000; await seen(); expect(n()).toBe(was); clock += 31 * 60_000; expect((await seen()).state).toBe('ok'); expect(n()).toBe(was + 1)
  })
  it('취소하면 그대로 두고 까닭을 말한다', async () => {
    api.deny = 'access_denied'; const { text } = await login(); expect(text).toContain('취소'); expect(g.on).toBe(false); expect(g.view(day).login?.err).toContain('취소'); expect(await sec.get('refresh')).toBeNull()
  })
  it('권한을 하나만 허용하면 잇지 않는다', async () => {
    api.scope = 'https://www.googleapis.com/auth/calendar.events'; await login(); expect(g.on).toBe(false); expect(g.view(day).login?.err).toContain('두 가지'); expect(await sec.get('refresh')).toBeNull()
  })
  it('남이 만든 돌아온 주소는 받지 않고, 진짜가 오면 그때 잇는다', async () => {
    const l = await g.login(); const u = new URL(await consent(l.url)), fake = new URL(u); fake.searchParams.set('state', 'x')
    expect((await fetch(fake)).status).toBe(400); expect(g.on).toBe(false); expect((await fetch(new URL('/favicon.ico', u))).status).toBe(404)
    expect((await fetch(u)).status).toBe(200); expect(g.on).toBe(true)
  })
  it('다른 기기에서 돌아온 주소를 붙여 넣어도 이어진다 — 다른 글은 거절', async () => {
    const l = await g.login(); await expect(g.finish('아무 글')).rejects.toThrow(/주소/); await g.finish(`  ${await consent(l.url)} `); expect(g.on).toBe(true)
  })
  it('10분이 지나면 닫힌다', async () => { const l = await g.login(); const back = await consent(l.url); clock += 11 * 60_000; await expect(g.finish(back)).rejects.toThrow(/다시/); expect(g.on).toBe(false) })
  it('다시 누르면 앞의 것은 버린다', async () => { const a = await g.login(), back = await consent(a.url); await g.login(); await expect(g.finish(back)).rejects.toThrow(); expect(g.on).toBe(false) })
  it('새 로그인이 실패해도 이어 둔 것은 그대로다', async () => { await login(); const key = await sec.get('refresh'); api.deny = 'access_denied'; await login(); expect(await sec.get('refresh')).toBe(key); expect(g.on).toBe(true) })
  it('그만 보기를 누르면 구글에서도 끊고 열쇠를 지운다', async () => { await login(); await g.disconnect(); expect(api.refresh.size).toBe(0); expect(await sec.get('refresh')).toBeNull(); expect(g.view(day).state).toBe('off') })
  it('열쇠가 풀리면 끊긴 것으로 알리고, 잠깐 끊긴 것과 가른다', async () => {
    await login(); api.logout(); expect((await seen()).state).toBe('err'); expect(g.view(day).login?.need).toBe(true)
    await login(); expect(g.view(day).login?.need).toBeUndefined(); api.fail = () => 503; expect((await seen()).state).toBe('err'); expect(g.view(day).login?.need).toBeUndefined()
  })
  it('열쇠고리를 못 열면 로그인이 풀린 것으로 치지 않는다', async () => { await login(); make(); sec.get = async () => { throw new Error('잠김') }; expect((await seen()).state).toBe('err'); expect(g.view(day).login?.need).toBeUndefined() })
})

describe('GC · 캘린더', () => {
  beforeEach(async () => { await login(); ev('me@example.com', '점심', 720, 60); ev('work@group', '강의', 600, 90); ev('off@group', '숨은 것', 660, 30); api.put('kr@holiday', { id: '성탄절', summary: '성탄절', start: { date: day }, end: { date: addDays(day, 1) } }) })
  const ids = (v: { events: { id: string }[] }) => v.events.map((e) => e.id).sort()
  it('구글 화면에서 켜 둔 캘린더만 읽고, 어느 캘린더인지와 색을 준다', async () => {
    const v = await seen(); expect(ids(v)).toEqual(['강의', '성탄절', '점심']); expect(v.events.find((e) => e.id === '강의')!.cal).toBe('work@group')
    expect(v.cals!.map((c) => [c.name, c.on, c.write])).toEqual([['me@example.com', true, true], ['강의', true, true], ['꺼 둔 것', false, true], ['한국 휴일', true, false]]); expect(v.cals![1].color).toBe('#f83a22')
  })
  it('끄면 바로 사라지고 켜면 읽어 온다 — 앱을 껐다 켜도 남는다', async () => {
    await seen(); g.show('work@group', false); expect(ids(g.view(day, clock))).toEqual(['성탄절', '점심'])
    g.show('off@group', true); expect(ids(await seen())).toEqual(['성탄절', '숨은 것', '점심']); make(); expect(ids(await seen())).toEqual(['성탄절', '숨은 것', '점심'])
  })
  it('하나를 못 읽어도 나머지는 보이고 어느 것인지 안다', async () => { api.fail = (r: { path: string }) => (r.path.includes('work') ? 503 : 0); const v = await seen(); expect(v.state).toBe('ok'); expect(ids(v)).toEqual(['성탄절', '점심']); expect(v.cals!.find((c) => c.id === 'work@group')!.bad).toBe(true) })
  it('여러 쪽으로 나뉘어 와도 다 읽는다', async () => { api.page = 2; for (let i = 0; i < 5; i++) ev('work@group', `w${i}`, 800 + i, 10); expect((await seen()).events.filter((e) => e.cal === 'work@group')).toHaveLength(6) })
  it('PL · 오늘을 새로 읽으면 플래너가 든 여러 날에도 옮긴다', async () => { await g.refreshSpan(day, 7); ev('work@group', '새 회의', 900, 30); await g.refresh(day); expect(ids(g.span(day, 7, clock).days[0])).toContain('새 회의') })
  it('한 주도 같은 캘린더로 읽는다', async () => { await g.refreshSpan(day, 7); expect(ids(g.span(day, 7, clock).days[0])).toEqual(['강의', '성탄절', '점심']) })
  it('같은 일정이 두 캘린더에 있으면 하나만 — 내가 고칠 수 있는 쪽으로', async () => { ev('kr@holiday', '점심', 720, 60); const v = await seen(); expect(v.events.filter((e) => e.id === '점심').map((e) => e.cal)).toEqual(['me@example.com']) })
})

describe('GC · 일정 고치기', () => {
  beforeEach(async () => { await login() })
  const to = (e: { title: string; from: number; to: number }, p: object = {}) => ({ title: e.title, day, at: e.from, min: e.to - e.from, ...p }), at = (cal: string, id: string) => { const e = api.evs.get(cal)!.get(id); return [e.summary, e.start.dateTime, e.end.dateTime, e.status] }
  it('옮기고 길이와 제목을 고치면 그 일정만 바뀐다', async () => {
    ev('work@group', '강의', 600, 90, { description: '줌', extendedProperties: { private: { other: '1' } } }); const e = await one('강의')
    await g.edit(e.cal!, e.id, to(e), { title: '새 강의', day: addDays(day, 1), at: 840, min: 60 })
    expect(at('work@group', '강의')).toEqual(['새 강의', rfc3339(addDays(day, 1), 840), rfc3339(addDays(day, 1), 900), 'confirmed']); const x = api.evs.get('work@group')!.get('강의'); expect([x.description, x.extendedProperties.private]).toEqual(['줌', { other: '1' }])
    expect(g.view(day, clock).events.map((v) => v.id)).toEqual([])
  })
  it('고친 것이 구글을 다시 읽기 전에도 바로 보인다', async () => { ev('work@group', '강의', 600, 90); const e = await one('강의'); await g.refreshSpan(day, 7); await g.edit(e.cal!, e.id, to(e), to(e, { at: 700 })); expect(g.view(day, clock).events[0].from).toBe(700); expect(g.span(day, 7, clock).days[0].events[0].from).toBe(700) })
  it('그사이 구글에서 바뀌었으면 고치지 않고 알린다', async () => {
    ev('work@group', '강의', 600, 90); const e = await one('강의'); ev('work@group', '강의', 630, 90); await expect(g.edit(e.cal!, e.id, to(e), to(e, { at: 700 }))).rejects.toMatchObject({ kind: 'stale' }); expect(at('work@group', '강의')[1]).toBe(rfc3339(day, 630)); expect(g.view(day, clock).events[0].from).toBe(630)
  })
  it('읽고 보내는 사이에 바뀌어도 덮지 않는다', async () => { ev('work@group', '강의', 600, 90); const e = await one('강의'), f = api.handle.bind(api); api.handle = (m: string, ...r: [string, Record<string, string>, string]) => { if (m === 'PATCH') { api.handle = f; ev('work@group', '강의', 630, 90) } return f(m, ...r) }; await expect(g.edit(e.cal!, e.id, to(e), to(e, { at: 700 }))).rejects.toMatchObject({ kind: 'stale' }); expect(at('work@group', '강의')[1]).toBe(rfc3339(day, 630)) })
  it.each([
    ['다른 사람', { organizer: { self: false } }], ['구글이 만든', { eventType: 'fromGmail' }], ['잠근', { locked: true }]
  ])('%s 일정은 까닭을 말하고 손대지 않는다', async (why, more) => {
    ev('me@example.com', 'x', 600, 60, more); const e = await one('x'), was = JSON.stringify(api.evs.get('me@example.com')!.get('x')); expect(e.lock).toContain(why)
    await expect(g.edit(e.cal!, e.id, to(e), to(e, { at: 700 }))).rejects.toMatchObject({ kind: 'lock' }); await expect(g.drop(e.cal!, e.id, to(e))).rejects.toMatchObject({ kind: 'lock' }); expect(JSON.stringify(api.evs.get('me@example.com')!.get('x'))).toBe(was)
  })
  it('EV · 참석자 · 반복 · 종일 · 자정을 넘는 것은 상세에서 고친다 — 끌어서 바로 고치기만 막는다', async () => {
    ev('me@example.com', 'g', 600, 60, { attendees: [{ email: 'a@b.c' }] }); ev('me@example.com', 'r', 700, 60, { recurringEventId: 'zz' }); api.put('me@example.com', { id: 'd', summary: 'd', start: { date: day }, end: { date: addDays(day, 1) } }); ev('me@example.com', 'n', 1400, 120)
    for (const [id, flag, why] of [['g', 'guests', '참석자'], ['r', 'rep', '반복'], ['d', 'allDay', '종일'], ['n', 'odd', '자정']] as const) {
      const e = await one(id); expect(e.lock).toBeUndefined(); expect(e[flag]).toBe(true)
      const err = await g.edit(e.cal!, e.id, to(e), to(e, { title: '바꿈', at: 600, min: 60 })).catch((x) => x); expect([err.kind, err.message]).toEqual(['lock', expect.stringContaining(why)]); await expect(g.drop(e.cal!, e.id, to(e))).rejects.toMatchObject({ kind: 'lock' })
    }
    expect(api.reqs.filter((r: { method: string; path: string }) => r.method !== 'GET' && r.path.startsWith('/calendar'))).toEqual([])
  })
  it('읽기만 되는 캘린더는 보기만 한다', async () => {
    ev('kr@holiday', 'h', 600, 60)
    for (const [id, why] of [['h', '읽기만']] as const) expect((await one(id)).lock).toContain(why)
    expect(api.reqs.filter((r: { method: string; path: string }) => r.method !== 'GET' && r.path.startsWith('/calendar'))).toEqual([])
  })
  it('지우고 되살린다 — 내가 지운 것만', async () => {
    ev('work@group', '강의', 600, 90); const e = await one('강의'); await g.drop(e.cal!, e.id, to(e)); expect(at('work@group', '강의')[3]).toBe('cancelled'); expect(g.view(day, clock).events).toEqual([])
    await g.revive(e.cal!, e.id); expect(at('work@group', '강의')).toEqual(['강의', rfc3339(day, 600), rfc3339(day, 690), 'confirmed']); expect(g.view(day, clock).events.map((x) => x.id)).toEqual(['강의'])
    ev('work@group', '남', 600, 90, { status: 'cancelled' }); await expect(g.revive('work@group', '남')).rejects.toMatchObject({ kind: 'gone' })
  })
  it('이상한 시각과 빈 제목은 보내지 않는다', async () => { ev('work@group', '강의', 600, 90); const e = await one('강의'); for (const p of [{ at: -1 }, { at: 1430, min: 60 }, { min: 0 }, { day: 'x' }, { title: ' ' }]) await expect(g.edit(e.cal!, e.id, to(e), to(e, p))).rejects.toThrow(); expect(at('work@group', '강의')[1]).toBe(rfc3339(day, 600)) })
})

/** GC · 배포 앞 검토에서 나온 것 — 진짜 일정이 잘못 바뀌는 길과, 로그인이 겹칠 때 */
describe('GC · 남의 것 · 안 고친 칸 · 겹친 로그인', () => {
  const to = (e: { title: string; from: number; to: number }, p: object = {}) => ({ title: e.title, day, at: e.from, min: e.to - e.from, ...p }), raw = (cal: string, id: string) => api.evs.get(cal)!.get(id)
  const wrote = () => api.reqs.filter((r: { method: string; path: string }) => r.method !== 'GET' && r.path.startsWith('/calendar'))
  const gate = () => { let open = () => {}; const p = new Promise<void>((r) => { open = r }); return { p, open } }
  /** 구글의 답을 붙잡아 둔다 — `hit` 가 고른 부름 하나만 */
  const stall = (hit: (url: string, o?: RequestInit) => boolean) => { const g1 = gate(), seen1 = gate(), f = api.fetch; let did = false; api.fetch = async (u: string, o?: RequestInit) => { if (did || !hit(String(u), o)) return f(u, o); did = true; const r = await f(u, o); seen1.open(); await g1.p; return r }; return { seen: seen1.p, go: g1.open } }

  it('함께 쓰는 캘린더에서 남이 만든 일정은 보기만 한다 — 누가 만들었는지 모르면 잠근다', async () => {
    await login(); ev('work@group', '동료 것', 600, 60, { creator: { email: 'other@example.com' } }); ev('work@group', '모름', 700, 60, { creator: undefined }); ev('work@group', '딴 데서 온 것', 800, 60, { organizer: { email: 'other@group' } }); ev('work@group', '내 것', 900, 60)
    for (const id of ['동료 것', '모름', '딴 데서 온 것']) { const e = await one(id); expect(e.lock).toContain('다른 사람'); await expect(g.drop(e.cal!, e.id, to(e))).rejects.toMatchObject({ kind: 'lock' }) }
    expect(wrote()).toEqual([]); expect((await one('내 것')).lock).toBeUndefined(); expect(JSON.stringify(g.view(day, clock))).not.toContain('other@')
  })
  it('바꾼 칸만 보낸다 — 이름 없는 일정과 빈칸이 이어진 이름은 옮겨도 그대로다', async () => {
    await login(); ev('work@group', 'n', 600, 60, { summary: undefined }); ev('work@group', 'sp', 700, 60, { summary: '팀  회의' })
    const n = await one('n'); await g.edit(n.cal!, 'n', to(n), to(n, { at: 660 })); expect(raw('work@group', 'n').summary).toBeUndefined(); expect(Object.keys(JSON.parse(wrote()[0].body))).toEqual(['start', 'end'])
    const m = await one('sp'); await g.edit(m.cal!, 'sp', to(m), to(m, { at: 780 })); expect(raw('work@group', 'sp').summary).toBe('팀  회의'); await g.edit(m.cal!, 'sp', to(m, { at: 780 }), to(m)); expect(raw('work@group', 'sp').start.dateTime).toBe(rfc3339(day, 700))
    await g.edit(m.cal!, 'sp', to(m), to(m, { title: '새   이름' })); expect(Object.keys(JSON.parse(wrote().at(-1).body))).toEqual(['summary']); await g.edit(m.cal!, 'sp', to(m, { title: '새   이름' }), to(m)); expect(raw('work@group', 'sp').summary).toBe('팀 회의')
    await g.edit(n.cal!, 'n', to(n, { at: 660 }), to(n, { at: 660, title: '이름' })); await g.edit(n.cal!, 'n', to(n, { at: 660, title: '이름' }), to(n, { at: 660 })); expect(raw('work@group', 'n').summary).toBe('')
  })
  it('다시 로그인할 때 다른 계정이면 바꾸지 않고, 구글에 그 계정을 먼저 보인다', async () => {
    await login(); const key = await sec.get('refresh'); api.cals[0].id = 'you@example.com'; const { l, text } = await login()
    expect(new URL(l.url).searchParams.get('login_hint')).toBe('me@example.com'); expect(text).toContain('me@example.com'); expect(await sec.get('refresh')).toBe(key); expect(g.view(day).account).toBe('me@example.com')
    await g.disconnect(); expect(new URL((await login()).l.url).searchParams.get('login_hint')).toBeNull(); expect(g.view(day).account).toBe('you@example.com')
  })
  it('옛 방식에서 넘어올 때도 같은 계정이어야 한다', async () => { g.connect('old@example.com'); const { text } = await login(); expect(text).toContain('old@example.com'); expect(g.view(day).via).toBe('gog'); expect(await sec.get('refresh')).toBeNull() })
  it('지우기의 답을 잃어도 지워졌으면 된 것이고, 되살릴 수 있다', async () => {
    await login(); ev('work@group', '강의', 600, 90); const e = await one('강의'), f = api.fetch; api.fetch = async (u: string, o?: RequestInit) => { const r = await f(u, o); if (o?.method === 'DELETE') throw new Error('끊김'); return r }; make(); await seen()
    await g.drop(e.cal!, e.id, to(e)); expect(raw('work@group', '강의').status).toBe('cancelled'); await g.revive(e.cal!, e.id); expect(raw('work@group', '강의').status).toBe('confirmed')
  })
  it('고치기의 답을 잃어도 고쳐졌으면 된 것이고, 안 고쳐졌으면 못 했다고 말한다', async () => {
    await login(); ev('work@group', '강의', 600, 90); const e = await one('강의'), f = api.fetch; let late = true
    api.fetch = async (u: string, o?: RequestInit) => { if (o?.method !== 'PATCH') return f(u, o); if (late) await f(u, o); throw new Error('끊김') }; make(); await seen()
    await g.edit(e.cal!, e.id, to(e), to(e, { at: 700 })); expect(g.view(day, clock).events[0].from).toBe(700); late = false
    await expect(g.edit(e.cal!, e.id, to(e, { at: 700 }), to(e, { at: 800 }))).rejects.toMatchObject({ kind: 'net' }); expect(g.view(day, clock).events[0].from).toBe(700)
  })
  it('초가 붙은 일정 · 아주 짧은 일정도 옮긴다. 길이가 없는 것은 까닭이 다르다', async () => {
    await login(); api.put('work@group', { id: 's', summary: 's', start: { dateTime: rfc3339(day, 600).replace(':00+', ':40+') }, end: { dateTime: rfc3339(day, 660) } }); ev('work@group', '짧은 것', 700, 3); ev('work@group', '점', 720, 0)
    const a = await one('s'); await g.edit(a.cal!, 's', to(a), to(a, { at: 630 })); expect(raw('work@group', 's').start.dateTime).toBe(rfc3339(day, 630))
    const b = await one('짧은 것'); await g.edit(b.cal!, b.id, to(b), to(b, { at: 750 })); expect(raw('work@group', '짧은 것').end.dateTime).toBe(rfc3339(day, 753)); await expect(g.edit(b.cal!, b.id, to(b, { at: 750 }), to(b, { at: 750, min: 2 }))).rejects.toMatchObject({ kind: 'lock' })
    expect((await one('점')).odd).toBe(true)
  })
  it('서머타임이 바뀌는 날에도 벽시계의 시각으로 보이고 옮겨진다', async () => {
    const tz = process.env.TZ; process.env.TZ = 'America/New_York'
    try {
      const d = '2027-03-14'; await login(); api.put('work@group', { id: 'x', summary: 'x', start: { dateTime: rfc3339(d, 600) }, end: { dateTime: rfc3339(d, 660) } }); await g.refresh(d); const e = g.view(d, clock).events[0]; expect([e.from, e.to]).toEqual([600, 660])
      await g.edit(e.cal!, 'x', { title: 'x', day: d, at: 600, min: 60 }, { title: 'x', day: d, at: 720, min: 60 }); expect(raw('work@group', 'x').start.dateTime).toBe('2027-03-14T12:00:00-04:00')
    } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz }
  })
  it('열쇠를 새로 받는 사이 다른 계정으로 이으면 옛 열쇠를 쓰지 않는다', async () => {
    await login(); clock += 2 * 3600_000; const s = stall((u, o) => u.endsWith('/token') && String(o?.body).includes('refresh_token')); make(); const old = auth.token().catch(() => 'x'); await s.seen
    await g.disconnect(); api.cals[0].id = 'you@example.com'; await login(); const now = await auth.token(); s.go(); await old; expect(await auth.token()).toBe(now); expect(await old).not.toMatch(/^x$/)
  })
  it('끄고 바로 다시 이어도 새 열쇠가 남는다', async () => {
    const s = stall((u) => u.endsWith('/revoke')); make(); await login(); const off = g.disconnect(); await s.seen; const on = login(); setTimeout(s.go, 30); await off; await on; expect(g.on).toBe(true); expect(await sec.get('refresh')).toMatch(/^1/)
    make(); expect((await seen()).state).toBe('ok')
  })
  it('마무리하는 사이에 그만두거나 끄면 잇지 않는다', async () => {
    for (const stop of [() => g.cancelLogin(), () => void g.disconnect()]) {
      const s = stall((u) => u.includes('calendarList/primary')); make(); const l = await g.login(), end = g.finish(await consent(l.url)).catch(() => {}); await s.seen; stop(); s.go(); await end; await new Promise((r) => setTimeout(r, 5)); expect(g.on).toBe(false); expect(await sec.get('refresh')).toBeNull(); expect(g.view(day).login?.err).toBeUndefined()
    }
  })
  it('옛 계정의 캘린더 목록이 늦게 와도 새 계정의 것을 덮지 않는다', async () => {
    const s = stall((u) => /calendarList\?/.test(u)); make(); await login(); const old = g.refresh(day).catch(() => {}); await s.seen; await g.disconnect(); api.cals[0].id = 'you@example.com'; api.evs.set('you@example.com', new Map()); await login(); const v = await seen(); s.go(); await old
    expect(g.view(day, clock).cals!.map((c) => c.id)).toEqual(v.cals!.map((c) => c.id)); expect(v.cals!.some((c) => c.id === 'you@example.com')).toBe(true)
  })
})
