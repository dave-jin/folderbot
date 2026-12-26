import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { alarmText, plainText, readForm, type EvForm } from '../../src/core/event'
import { addDays } from '../../src/core/day'
import { GoogleAuth, MemSecrets } from '../../src/host/gauth'
import { Gcal, rfc3339 } from '../../src/host/gcal'
// @ts-expect-error 화면 검사와 함께 쓰는 순수 js
import { FakeApi } from '../fixtures/fake-google-api.mjs'

/** EV · 일정 상세 — 만들기 · 고치기 · 반복 세 갈래 · 초대 · 답하기 · 사람 찾기 · 되돌리기. 구글만 가짜다 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const ME = 'me@example.com', D = '2027-02-01'   // 월요일
let api: any, g: Gcal, clock: number
const consent = async (url: string) => (await api.fetch(url)).headers.get('location')!
beforeEach(async () => {
  clock = new Date(2027, 1, 1, 9).getTime(); api = new FakeApi(() => clock)
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-ev-')), auth = new GoogleAuth({ dataDir, secrets: new MemSecrets(), fetch: api.fetch as typeof fetch, base: 'http://127.0.0.1:9', client: { id: 'test-client', secret: 'test-secret' }, now: () => clock })
  g = new Gcal({ dataDir, changed: () => {}, bin: () => null, auth, now: () => clock }); await g.finish(await consent((await g.login()).url))
})
const form = (o: Partial<EvForm> = {}) => readForm({ title: '일', day: D, at: 600, min: 60, ...o })
/** `from` 부터 네 주 — [날-첫날, 시작 분, 이름] */
const look = async (from = D, n = 28) => { g.span(from, n); await g.refreshSpan(from, n); (g as any).spans.clear(); g.span(from, n); await g.refreshSpan(from, n); return g.span(from, n).days.flatMap((d, i) => d.events.map((e) => ({ i, id: e.id, at: e.from, title: e.title, e }))) }
const days = async (t = '일') => (await look()).filter((x) => x.title === t).map((x) => x.i)
const nth = async (i: number) => { const x = (await look()).find((y) => y.i === i)!; return g.ev.detail(x.e.cal!, x.id) }
const raw = (id: string) => api.evs.get(ME).get(id)

describe('EV · 만들기', () => {
  it('이름 · 때 · 장소 · 알림 · 설명을 담아 만들고 되돌린다', async () => {
    const r = await g.ev.add('', form({ place: '을지로', alarm: 30, desc: '메모' }), false), e = raw(r.id)
    expect([e.summary, e.start.dateTime, e.location, e.reminders, e.description, e.attendees]).toEqual(['일', rfc3339(D, 600), '을지로', { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] }, '메모', undefined])
    expect(await g.ev.detail(ME, r.id)).toMatchObject({ title: '일', day: D, at: 600, min: 60, allDay: false, rep: false, rule: null, place: '을지로', alarm: 30, desc: '메모', people: [], meet: false, calName: ME })
    await g.ev.undo(r.key!); expect(await days()).toEqual([]); await expect(g.ev.undo(r.key!)).rejects.toMatchObject({ kind: 'gone' })
  })
  it('종일 이틀 · 자정을 넘는 일정', async () => {
    const a = await g.ev.add(ME, form({ allDay: true, at: 0, min: 2880 }), false), b = await g.ev.add(ME, form({ title: '밤', at: 1380, min: 120 }), false)
    expect([raw(a.id).start, raw(a.id).end]).toEqual([{ date: D }, { date: addDays(D, 2) }]); expect(await days()).toEqual([0, 1]); expect((await look()).filter((x) => x.title === '밤').map((x) => [x.i, x.e.odd])).toEqual([[0, true], [1, true]])
    expect(await g.ev.detail(ME, a.id)).toMatchObject({ allDay: true, min: 2880 }); expect(await g.ev.detail(ME, b.id)).toMatchObject({ day: D, at: 1380, min: 120 })
  })
  it('반복은 규칙에 맞는 첫날부터 선다', async () => { await g.ev.add(ME, form({ rule: 'FREQ=WEEKLY;BYDAY=WE' }), false); expect(await days()).toEqual([2, 9, 16, 23]); expect((await nth(2)).rule).toBe('FREQ=WEEKLY;BYDAY=WE') })
  it('시각이 있는 반복의 끝은 그날까지 든다', async () => { await g.ev.add(ME, form({ rule: `FREQ=DAILY;UNTIL=${addDays(D, 2).replace(/-/g, '')}` }), false); expect(await days()).toEqual([0, 1, 2]); expect((await nth(1)).rule).toBe('FREQ=DAILY;UNTIL=20270203') })
  it('읽기만 되는 캘린더 · 이름 없는 것 · 이상한 값은 보내지 않는다', async () => {
    await expect(g.ev.add('kr@holiday', form(), false)).rejects.toMatchObject({ kind: 'lock' }); await expect(g.ev.add(ME, { title: '일' }, false)).rejects.toMatchObject({ kind: 'lock' })
    for (const bad of [{ title: ' ' }, { day: '2027-02-30', at: 0, min: 60 }, { day: D, at: 1500, min: 60 }, { day: D, at: 0, min: 90, allDay: true }, { rule: 'FREQ=HOURLY' }, { alarm: -1 }, { people: [{ mail: '김하늘' }] }, { people: [{ mail: 'a@b.c,d@e.f' }] }]) expect(() => readForm(bad)).toThrow()
    expect(api.live()).toEqual([])
  })
})

describe('EV · 초대', () => {
  const two = [{ mail: 'haneul@example.com', name: '김하늘' }, { mail: 'seojun@example.com' }]
  it('메일은 보내라고 한 부름에서만 나간다 — 나간 일에는 되돌리기가 없다', async () => {
    const a = await g.ev.add(ME, form({ people: two }), false); expect(api.mails).toEqual([]); expect(a.key).toBeTruthy()
    const b = await g.ev.add(ME, form({ people: two, title: '둘' }), true); expect(api.mails.map((m: any) => m.to)).toEqual([two.map((p) => p.mail)]); expect(b.key).toBeUndefined()
    const c = await g.ev.add(ME, form({ title: '혼자' }), true); expect(api.mails).toHaveLength(1); expect(c.key).toBeTruthy()
    expect((await g.ev.detail(ME, a.id)).people).toEqual([{ mail: ME, state: 'yes', me: true, org: true }, { mail: 'haneul@example.com', name: '김하늘', state: 'wait' }, { mail: 'seojun@example.com', state: 'wait' }])
  })
  it('사람을 더하고 빼도 남은 사람의 답은 그대로다', async () => {
    const a = await g.ev.add(ME, form({ people: two }), false); const e = raw(a.id); api.put(ME, { ...e, attendees: e.attendees.map((x: any) => (x.email === two[0].mail ? { ...x, responseStatus: 'accepted' } : x)) })
    const d = await g.ev.detail(ME, a.id); const r = await g.ev.save(ME, a.id, d.etag, readForm({ people: [two[0], { mail: 'new@example.com' }] }), 'one', false)
    expect(raw(a.id).attendees.map((x: any) => [x.email, x.responseStatus])).toEqual([[ME, 'accepted'], [two[0].mail, 'accepted'], ['new@example.com', 'needsAction']]); expect(api.mails).toEqual([])
    await g.ev.undo(r.key!); expect(raw(a.id).attendees.map((x: any) => x.email)).toEqual([ME, ...two.map((p) => p.mail)])
    const f = await g.ev.detail(ME, a.id); await g.ev.save(ME, a.id, f.etag, readForm({ people: [] }), 'one', false); expect(raw(a.id).attendees).toEqual([])
  })
  it('화상 회의 링크를 달고 뗀다', async () => {
    const a = await g.ev.add(ME, form({ meet: true }), false), d = await g.ev.detail(ME, a.id); expect(d.meetUrl).toMatch(/^https:\/\/meet/)
    await g.ev.save(ME, a.id, d.etag, readForm({ meet: false }), 'one', false); expect((await g.ev.detail(ME, a.id)).meet).toBe(false)
  })
  it('초대받은 일정은 내 답만 바꾼다', async () => {
    api.put(ME, { id: 'inv', summary: '신년 모임', start: { dateTime: rfc3339(D, 840) }, end: { dateTime: rfc3339(D, 900) }, creator: { email: 'doyun@example.com' }, organizer: { email: 'doyun@example.com', displayName: '박도윤' }, attendees: [{ email: 'doyun@example.com', organizer: true, responseStatus: 'accepted' }, { email: ME, self: true, responseStatus: 'needsAction' }] })
    const e = (await look()).find((x) => x.id === 'inv')!; expect(e.e.asked).toBe(true); const d = await g.ev.detail(ME, 'inv'); expect([d.by, d.mine, !!d.lock]).toEqual(['박도윤', 'wait', true])
    await expect(g.ev.save(ME, 'inv', d.etag, readForm({ title: '바꿈' }), 'one', false)).rejects.toMatchObject({ kind: 'lock' }); await expect(g.ev.drop(ME, 'inv', d.etag, 'one', false)).rejects.toMatchObject({ kind: 'lock' })
    const r = await g.ev.answer(ME, 'inv', 'yes', false); expect(raw('inv').attendees.map((x: any) => x.responseStatus)).toEqual(['accepted', 'accepted']); await g.ev.undo(r.key); expect(raw('inv').attendees[1].responseStatus).toBe('needsAction'); expect(api.mails).toEqual([])
    const m = await g.ev.add(ME, form(), false); await expect(g.ev.answer(ME, m.id, 'yes', false)).rejects.toMatchObject({ kind: 'lock' })
  })
  it('초대한 사람의 주소는 목록에 싣지 않는다', async () => { await g.ev.add(ME, form({ people: two }), false); await look(); expect(JSON.stringify(g.span(D, 28))).not.toContain('haneul@'); expect((await look())[0].e.guests).toBe(true) })
})

describe('EV · 고치기', () => {
  it('고친 칸만 보낸다 — 서식 있는 설명과 여러 알림은 그대로 남는다', async () => {
    api.put(ME, { id: 'x', summary: '일', description: '<p>하나<br>둘</p>', reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 60 }, { method: 'popup', minutes: 10 }] }, start: { dateTime: rfc3339(D, 600) }, end: { dateTime: rfc3339(D, 660) } })
    const d = await g.ev.detail(ME, 'x'); expect([d.desc, d.alarm]).toEqual(['하나\n둘', 10]); const { cal: _c, id: _i, etag, ...rest } = d
    await g.ev.save(ME, 'x', etag, readForm({ ...rest, title: '새 이름' }), 'one', false); expect(Object.keys(JSON.parse(api.reqs.at(-1).body))).toEqual(['summary']); expect(raw('x').description).toBe('<p>하나<br>둘</p>')
    const n = api.reqs.length, d2 = await g.ev.detail(ME, 'x'); expect(await g.ev.save(ME, 'x', d2.etag, readForm({ title: '새 이름' }), 'one', false)).toEqual({}); expect(api.reqs.slice(n).every((r: any) => r.method === 'GET')).toBe(true)
  })
  it('시각을 종일로, 종일을 시각으로 바꾸고 되돌린다', async () => {
    const a = await g.ev.add(ME, form(), false), d = await g.ev.detail(ME, a.id), r = await g.ev.save(ME, a.id, d.etag, readForm({ day: D, at: 0, min: 1440, allDay: true }), 'one', false); expect(raw(a.id).start).toEqual({ date: D })
    await g.ev.undo(r.key!); expect(raw(a.id).start.dateTime).toBe(rfc3339(D, 600)); expect(raw(a.id).start.date).toBeUndefined()
  })
  it('본 뒤에 구글에서 바뀌었으면 멈춘다', async () => { const a = await g.ev.add(ME, form(), false), d = await g.ev.detail(ME, a.id); api.put(ME, { ...raw(a.id), summary: '남이 바꿈' }); await expect(g.ev.save(ME, a.id, d.etag, readForm({ title: '내 것' }), 'one', false)).rejects.toMatchObject({ kind: 'stale' }); await expect(g.ev.drop(ME, a.id, d.etag, 'one', false)).rejects.toMatchObject({ kind: 'stale' }); expect(raw(a.id).summary).toBe('남이 바꿈') })
  it('되돌리기 앞에 또 바뀌었으면 덮지 않는다', async () => { const a = await g.ev.add(ME, form(), false), d = await g.ev.detail(ME, a.id), r = await g.ev.save(ME, a.id, d.etag, readForm({ title: '둘' }), 'one', false); api.put(ME, { ...raw(a.id), summary: '셋' }); await expect(g.ev.undo(r.key!)).rejects.toMatchObject({ kind: 'stale' }); expect(raw(a.id).summary).toBe('셋') })
  it('한 번짜리를 반복으로 바꾼다', async () => { const a = await g.ev.add(ME, form(), false), d = await g.ev.detail(ME, a.id), r = await g.ev.save(ME, a.id, d.etag, readForm({ rule: 'FREQ=WEEKLY;BYDAY=MO' }), 'one', false); expect(await days()).toEqual([0, 7, 14, 21]); await g.ev.undo(r.key!); expect(await days()).toEqual([0]) })
})

describe('EV · 반복 일정 세 갈래', () => {
  beforeEach(async () => { await g.ev.add(ME, form({ rule: 'FREQ=WEEKLY;BYDAY=MO' }), false) })
  it('이 일정만', async () => {
    const d = await nth(7); const r = await g.ev.save(ME, d.id, d.etag, readForm({ day: addDays(D, 8), at: 700, min: 30 }), 'one', false); expect(await days()).toEqual([0, 8, 14, 21])
    await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21]); const e = await nth(14); await expect(g.ev.save(ME, e.id, e.etag, readForm({ rule: null }), 'one', false)).rejects.toMatchObject({ kind: 'lock' })
  })
  it('모든 일정 — 하루 옮기면 요일도 옮겨진다', async () => {
    const d = await nth(14), r = await g.ev.save(ME, d.id, d.etag, readForm({ title: '새', day: addDays(D, 15), at: 840, min: 45 }), 'all', false); expect(await days('새')).toEqual([1, 8, 15, 22]); expect((await look())[0].at).toBe(840); expect((await nth(8)).rule).toBe('FREQ=WEEKLY;BYDAY=TU')
    await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21])
  })
  it('이 일정부터 뒤로 — 앞의 것은 그대로, 뒤의 것만 바뀐다', async () => {
    const d = await nth(14), r = await g.ev.save(ME, d.id, d.etag, readForm({ title: '뒤', day: addDays(D, 16), at: 900, min: 60 }), 'after', false); expect(await days()).toEqual([0, 7]); expect(await days('뒤')).toEqual([16, 23])
    await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21]); expect(await days('뒤')).toEqual([])
  })
  it('첫 회차에서 «뒤로» 는 모두와 같다', async () => { const d = await nth(0); await g.ev.save(ME, d.id, d.etag, readForm({ title: '모두' }), 'after', false); expect(await days('모두')).toEqual([0, 7, 14, 21]); expect(api.live().filter((e: any) => e.recurrence)).toHaveLength(1) })
  it('반복을 그만두면 고른 날 하나만 남는다', async () => { const d = await nth(14); await g.ev.save(ME, d.id, d.etag, readForm({ rule: null }), 'all', false); expect(await days()).toEqual([14]) })
  it('뒤로만 반복을 바꾼다', async () => { const d = await nth(14); await g.ev.save(ME, d.id, d.etag, readForm({ rule: 'FREQ=DAILY;COUNT=3' }), 'after', false); expect(await days()).toEqual([0, 7, 14, 15, 16]) })
  it('횟수로 끝나는 반복을 가르면 남은 수만 선다', async () => { const b = await g.ev.add(ME, form({ title: '셈', rule: 'FREQ=DAILY;COUNT=5' }), false); const x = (await look()).find((y) => y.title === '셈' && y.i === 3)!, d = await g.ev.detail(ME, x.id); await g.ev.save(ME, x.id, d.etag, readForm({ day: addDays(D, 3), at: 660, min: 60 }), 'after', false); expect(await days('셈')).toEqual([0, 1, 2, 3, 4]); expect((await look()).filter((y) => y.title === '셈').map((y) => y.at)).toEqual([600, 600, 600, 660, 660]); expect(b.id).toBeTruthy() })
  it('지우기도 셋으로 가른다', async () => {
    let d = await nth(7), r = await g.ev.drop(ME, d.id, d.etag, 'one', false); expect(await days()).toEqual([0, 14, 21]); await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21])
    d = await nth(14); r = await g.ev.drop(ME, d.id, d.etag, 'after', false); expect(await days()).toEqual([0, 7]); await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21])
    d = await nth(14); r = await g.ev.drop(ME, d.id, d.etag, 'all', false); expect(await days()).toEqual([]); await g.ev.undo(r.key!); expect(await days()).toEqual([0, 7, 14, 21])
  })
  it('새 반복을 만든 뒤 앞을 못 끊으면 새것을 거둔다', async () => { const d = await nth(14); api.fail = (r: any) => (r.method === 'PATCH' ? 500 : 0); await expect(g.ev.save(ME, d.id, d.etag, readForm({ title: '뒤' }), 'after', false)).rejects.toThrow(); api.fail = () => 0; expect(await days()).toEqual([0, 7, 14, 21]); expect(await days('뒤')).toEqual([]) })
  it('못 읽는 규칙은 이름은 고치되 날은 옮기지 않는다', async () => {
    api.put(ME, { id: 'odd', summary: '이상', recurrence: ['RRULE:FREQ=DAILY;INTERVAL=7;BYHOUR=10'], start: { dateTime: rfc3339(D, 600), timeZone: 'Asia/Seoul' }, end: { dateTime: rfc3339(D, 660), timeZone: 'Asia/Seoul' } })
    const x = (await look()).find((y) => y.title === '이상' && y.i === 7)!, d = await g.ev.detail(ME, x.id); expect([d.rep, d.rule, d.odd]).toEqual([true, null, true])
    await g.ev.save(ME, x.id, d.etag, readForm({ title: '이상2' }), 'all', false); const e = await g.ev.detail(ME, x.id); expect(e.title).toBe('이상2'); await expect(g.ev.save(ME, x.id, e.etag, readForm({ day: addDays(D, 8), at: 600, min: 60 }), 'all', false)).rejects.toMatchObject({ kind: 'lock' })
  })
})

describe('EV · 사람 찾기', () => {
  beforeEach(() => { api.contacts = [['김하늘', 'haneul@example.com'], ['김하준', 'hajun@example.com']]; api.others = [['김하린', 'harin@example.com'], ['', 'haneul@example.com']] })
  it('연락처가 먼저, 메일을 주고받은 사람이 다음 — 같은 주소는 한 번', async () => { expect(await g.ev.people('')).toEqual({ people: [] }); expect((await g.ev.people('김하')).people).toEqual([{ mail: 'haneul@example.com', name: '김하늘', from: 'contact' }, { mail: 'hajun@example.com', name: '김하준', from: 'contact' }, { mail: 'harin@example.com', name: '김하린', from: 'mail' }]) })
  it('연락처를 허용하지 않아도 캘린더는 이어지고, 찾기만 못 한다', async () => {
    api.scope = api.scope.split(' ').slice(0, 2).join(' '); await g.disconnect(); await g.finish(await consent((await g.login()).url)); expect(g.on).toBe(true); expect(await g.ev.people('김')).toEqual({ people: [], need: true }); expect((await g.ev.add(ME, form({ people: [{ mail: 'a@b.co' }] }), false)).id).toBeTruthy()
  })
  it('구글이 막으면 못 읽었다고 말한다', async () => { api.fail = (r: any) => (r.path.startsWith('/v1/') ? 403 : 0); expect((await g.ev.people('김')).err).toContain('못 읽') })
})

describe('EV · 글', () => {
  it('서식을 글로', () => { expect(plainText('<b>가</b>&nbsp;나 &amp; 다<ul><li>하나</li><li>둘</li></ul><a href="https://a.b/c">문서</a>')).toBe('가 나 & 다\n- 하나\n- 둘\n문서 (https://a.b/c)'); expect(plainText('a < b & c')).toBe('a < b & c') })
  it('알림', () => { expect([null, 'cal' as const, 0, 10, 120, 1440, 2880].map(alarmText)).toEqual(['알림 없음', '기본 알림', '시작할 때', '10분 전', '2시간 전', '하루 전', '2일 전']) })
})
