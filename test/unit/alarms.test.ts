import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { PREFS_DEFAULT, dayText, eventBody, readPrefs, toAlarmEvent, type NotifyPrefs, type Ring } from '../../src/core/alarms'
import { addDays } from '../../src/core/day'
import { parseTodo } from '../../src/core/todo'
import { Alarms } from '../../src/host/alarms'
import { rfc3339 } from '../../src/host/gcal'

/** AL · 일정 · 할 일 알림 — 제때, 한 번만. 시계 · 구글 · 할 일만 가짜고 셈과 장부는 진짜다 */
const DAY = '2027-01-05', MIN = 60_000
const t = (h: number, m = 0, day = DAY): number => { const [y, mo, d] = day.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime() }
type Raw = Record<string, unknown>
let file: string, now: number, prefs: NotifyPrefs, rung: Ring[], events: Raw[], bad: string[], todo: string, ids: string[], owner: boolean, on: boolean, rev: number, fail: boolean, reads: number, basic: number[], a: Alarms
const make = () => { a = new Alarms({ file, now: () => now, prefs: () => prefs, owner: () => owner, ring: (r) => rung.push(r),
  gcal: { get on() { return on }, get rev() { return rev }, forAlarms: async (from, to) => { reads++; if (fail) throw new Error('끊김'); return { events: events.filter((e) => { const s = e.start as { date?: string; dateTime?: string }, x = s.date ? t(0, 0, s.date) : Date.parse(s.dateTime!); return x >= t(0, 0, from) - 86_400_000 * 3 && x < t(0, 0, to) && !bad.includes(String(e._cal)) }), bad, basic: () => basic } } },
  day: { all: function* () { for (const x of parseTodo(todo)) yield { p: { id: 'b1', name: '제품_시험', abs: '/' }, t: x } } as never, calIds: () => new Set(ids) } }) }
/** 시계를 옮기고 한 번 돈다 — 그 자리에서 새로 울린 것만 준다 */
const at = async (ms: number): Promise<Ring[]> => { now = ms; const n = rung.length; await a.kick(); return rung.slice(n) }
const ev = (id: string, h: number, m: number, min = 60, more: Raw = {}): Raw => ({ id, summary: id, _cal: 'me', start: { dateTime: rfc3339(DAY, h * 60 + m) }, end: { dateTime: rfc3339(DAY, h * 60 + m + min) }, reminders: { useDefault: true }, ...more })
const titles = (r: Ring[]) => r.map((x) => `${x.silent ? '(목록) ' : ''}${x.title} · ${x.body}`)
beforeEach(async () => { file = join(mkdtempSync(join(tmpdir(), 'fb-al-')), 'alarms.json'); now = t(12); prefs = { ...PREFS_DEFAULT }; rung = []; events = []; bad = []; todo = ''; ids = []; owner = true; on = true; rev = 1; fail = false; reads = 0; basic = [10]; make(); await a.kick() })

describe('일정', () => {
  it('구글의 기본 시각에 한 번만 울린다', async () => {
    events = [ev('제품 리뷰 회의', 14, 0)]
    expect(await at(t(13, 49))).toEqual([]); expect(titles(await at(t(13, 50)))).toEqual(['제품 리뷰 회의 · 10분 뒤 시작 · 오후 2:00–3:00'])
    for (const m of [51, 55, 59]) expect(await at(t(13, m))).toEqual([]); expect(await at(t(14))).toEqual([])
  })
  it('일정에 정한 시각이 기본을 이긴다 · 메일 알림은 세지 않는다 · 없음이면 안 울린다', async () => {
    events = [ev('둘', 15, 0, 60, { reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'popup', minutes: 0 }, { method: 'email', minutes: 60 }] } }), ev('없음', 15, 0, 60, { reminders: { useDefault: false } })]
    expect(await at(t(14, 0))).toEqual([]); expect((await at(t(14, 30))).map((r) => r.title)).toEqual(['둘']); expect(await at(t(14, 50))).toEqual([]); expect(titles(await at(t(15)))).toEqual(['둘 · 지금 시작 · 오후 3:00–4:00'])
  })
  it('«모두 5분 전» 이면 일정마다 정한 시각 대신 그때 울린다', async () => {
    prefs = { ...prefs, event: 5 }; events = [ev('가', 14, 0), ev('없음', 14, 0, 60, { reminders: { useDefault: false } })]
    expect(await at(t(13, 50))).toEqual([]); expect((await at(t(13, 55))).map((r) => r.title).sort()).toEqual(['가', '없음'])
  })
  it('🔴 울리기 직전에 취소하거나 옮긴 일정은 울리지 않는다 — 옮긴 시각에 다시 울린다', async () => {
    events = [ev('취소', 14, 0), ev('옮김', 14, 0)]; await at(t(13, 46))
    events = [ev('취소', 14, 0, 60, { status: 'cancelled' }), ev('옮김', 16, 0)]
    expect(await at(t(13, 50))).toEqual([]); expect((await at(t(15, 50))).map((r) => r.title)).toEqual(['옮김'])
  })
  it('울린 뒤에 시각을 옮기면 새 시각에 한 번 더 울린다', async () => {
    events = [ev('회의', 14, 0)]; expect(await at(t(13, 50))).toHaveLength(1); events = [ev('회의', 14, 30)]; expect(await at(t(13, 57))).toEqual([]); expect(await at(t(14, 20))).toHaveLength(1)
  })
  it('거절 · 근무 위치 · Akiflow 복사본 · 할 일로 이미 보이는 칸은 울리지 않고, 같은 일정이 두 캘린더에 있어도 한 번이다', async () => {
    events = [ev('거절', 14, 0, 60, { attendees: [{ self: true, responseStatus: 'declined' }] }), ev('집', 14, 0, 60, { eventType: 'workingLocation' }), ev('사본', 14, 0, 60, { description: 'Created by <a href="https://akiflow.com/">Akiflow</a>' }), ev('내 할 일', 14, 0), ev('진짜', 14, 0), ev('진짜', 14, 0, 60, { _cal: 'team' })]; ids = ['내 할 일']
    expect((await at(t(13, 50))).map((r) => r.title)).toEqual(['진짜'])
  })
  it('밖에서 늦게 넣은 일정 — 알림 시각이 두 번의 읽기 사이면 놓치지 않는다', async () => {
    await at(t(13, 48)); events = [ev('갑자기', 14, 0)]; expect(titles(await at(t(13, 53)))).toEqual(['갑자기 · 7분 뒤 시작 · 오후 2:00–3:00'])
  })
  it('종일 일정은 아침 모음에 들고, 직접 건 알림만 따로 울린다', async () => {
    const day = (id: string, more: Raw = {}): Raw => ({ id, summary: id, _cal: 'me', start: { date: '2027-01-06' }, end: { date: '2027-01-07' }, reminders: { useDefault: true }, ...more })
    events = [day('휴가'), day('생일', { reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 540 }] } })]
    expect(titles(await at(t(15)))).toEqual(['생일 · 내일 · 종일']); expect(titles(await at(t(9, 0, '2027-01-06')))).toEqual(['오늘 종일 일정 2개 · 휴가 · 생일'])
  })
  it('하루 넘게 앞서 거는 알림도 울린다(먼 일정)', async () => {
    const far = addDays(DAY, 7); events = [{ id: '출장', summary: '출장', _cal: 'me', start: { dateTime: rfc3339(far, 600) }, end: { dateTime: rfc3339(far, 660) }, reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 7 * 1440 - 180 }] } }]
    expect(await at(t(12, 59))).toEqual([]); expect(titles(await at(t(13)))).toEqual(['출장 · 1월 12일(화) · 오전 10:00–11:00'])
  })
  it('구글을 못 읽으면 들고 있던 것으로 울리고, 못 읽은 캘린더의 일정도 잊지 않는다', async () => {
    events = [ev('가', 14, 0), ev('팀', 14, 30, 60, { _cal: 'team' })]; await at(t(13, 40)); fail = true; expect((await at(t(13, 50))).map((r) => r.title)).toEqual(['가'])
    fail = false; bad = ['team']; await at(t(14, 0)); expect((await at(t(14, 20))).map((r) => r.title)).toEqual(['팀'])
  })
  it('회의 링크와 장소 — 주소만 적힌 장소는 장소로 치지 않는다', () => {
    const one = (x: Raw) => toAlarmEvent(ev('가', 14, 0, 60, x), () => [10])!
    expect(one({ conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://meet.google.com/a' }] }, location: '회의실 B' })).toMatchObject({ join: 'https://meet.google.com/a', place: '회의실 B' })
    const z = one({ location: 'https://us02web.zoom.us/j/123' }); expect(z.join).toBe('https://us02web.zoom.us/j/123'); expect(z.place).toBeUndefined(); expect(one({ hangoutLink: 'javascript:alert(1)' }).join).toBeUndefined()
  })
  it('캘린더를 잇지 않았거나 일정을 껐으면 구글을 읽지 않는다 · 껐던 동안의 것은 켜도 안 울린다', async () => {
    const n = reads; on = false; events = [ev('가', 14, 0)]; expect(await at(t(13, 50))).toEqual([]); expect(reads).toBe(n)
    on = true; rev++; expect(await at(t(13, 52))).toEqual([])
    prefs = readPrefs({ kinds: { event: { mac: false, phone: false }, day: { mac: false, phone: false } } }); const m = reads; await at(t(14, 0)); expect(reads).toBe(m)
  })
})

describe('할 일', () => {
  const line = (title: string, time = '', day = DAY, more = '') => `- [ ] ${title}: 약 30분 ⏳ ${day}${time ? ` <!-- at:${time} -->` : ''}${more}\n`
  it('시각을 읽는다(검사 자신이 헛돌지 않게)', () => expect(parseTodo(line('견적서', '15:30'))[0]).toMatchObject({ title: '견적서', sched: DAY, at: '15:30' }))
  it('잡아 둔 시각에 한 번 울린다 — 끝냈거나 옮겼으면 안 울린다', async () => {
    todo = line('견적서', '15:30') + line('끝낼 일', '15:30') + line('옮길 일', '15:30'); expect(await at(t(15, 29))).toEqual([])
    todo = line('견적서', '15:30') + line('끝낼 일', '15:30').replace('[ ]', '[x]') + line('옮길 일', '16:00')
    expect(titles(await at(t(15, 30)))).toEqual(['견적서 · 지금 시작할 시간 · 30분 · 제품_시험']); expect(await at(t(15, 31))).toEqual([]); expect((await at(t(16))).map((r) => r.title)).toEqual(['옮길 일'])
  })
  it('5분 전으로 고르면 그때 울린다', async () => { prefs = { ...prefs, task: 5 }; todo = line('견적서', '15:30'); expect(titles(await at(t(15, 25)))).toEqual(['견적서 · 5분 뒤 시작할 시간 · 30분 · 제품_시험']); expect(await at(t(15, 30))).toEqual([]) })
  it('아침 모음 — 시각을 잡은 일과 끝낸 일은 빼고 하루 한 번', async () => {
    const d = '2027-01-06'; todo = line('발표 자료', '', d) + line('영수증', '', DAY) + line('시각 있음', '15:00', d) + line('끝', '', d).replace('[ ]', '[x]')
    expect(titles(await at(t(9, 0, d)))).toEqual(['오늘 할 일 2개 · 발표 자료 · 영수증']); expect(await at(t(9, 5, d))).toEqual([]); expect((await at(t(9, 0, addDays(d, 1)))).filter((r) => !r.silent)).toHaveLength(1)
  })
  it('할 일이 없는 아침은 조용하다 · 네 개까지만 적는다', async () => { expect(await at(t(9, 0, '2027-01-06'))).toEqual([]); expect(dayText({ todos: ['1', '2', '3', '4', '5'], events: ['종일'] })).toEqual({ title: '오늘 할 일 5개 · 종일 일정 1개', body: '종일 · 1 · 2 · 3 외 2개' }) })
})

describe('껐다 켜기 · 두 맥 · 다시', () => {
  it('🔴 다시 켜도 두 번 울리지 않는다', async () => { events = [ev('가', 14, 0)]; todo = `- [ ] 할 일 ⏳ ${DAY} <!-- at:13:50 -->\n`; expect(await at(t(13, 50))).toHaveLength(2); make(); expect(await at(t(13, 50) + 5000)).toEqual([]); expect(await at(t(13, 58))).toEqual([]) })
  it('꺼져 있던 사이 — 시작하고 10분 안이면 울리고, 지났으면 목록에만. 알림 둘을 놓쳤으면 하나만', async () => {
    events = [ev('막 시작', 14, 0), ev('지남', 13, 0, 30, { reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'popup', minutes: 5 }] } })]; a.close(); now = t(14, 5); make()
    expect(titles(await at(t(14, 5)))).toEqual(['(목록) 지남 · 1시간 5분 전에 시작 · 오후 1:00–1:30', '막 시작 · 5분 전에 시작 · 오후 2:00–3:00']); expect(await at(t(14, 6))).toEqual([])
  })
  it('처음 켠 맥은 그 앞의 것을 쏟아내지 않는다', async () => { file += '2'; events = [ev('가', 14, 0)]; now = t(13, 55); make(); expect(await at(t(13, 55))).toEqual([]); expect(await at(t(14, 1))).toEqual([]) })
  it('주인 맥이 아니면 울리지 않고, 넘겨받아도 지난 것을 울리지 않는다', async () => { owner = false; events = [ev('가', 14, 0)]; expect(await at(t(13, 50))).toEqual([]); owner = true; expect(await at(t(13, 51))).toEqual([]) })
  it('«10분 뒤 다시» 는 껐다 켜도 남고, 그사이 취소한 일정은 다시 울리지 않는다', async () => {
    events = [ev('가', 14, 0), ev('나', 14, 0)]; const r = await at(t(13, 50)); for (const x of r) a.later(x.ref, x.title, 10); await a.kick(); make(); events = [ev('가', 14, 0)]
    expect(titles(await at(t(14)))).toEqual(['가 · 지금 시작 · 오후 2:00–3:00']); expect(await at(t(14, 1))).toEqual([]); expect(JSON.parse(readFileSync(file, 'utf8')).snoozes).toEqual([])
  })
  it('알림이 가리키는 할 일을 다시 찾는다 — 줄이 밀려도 찾고, 시각을 옮겼으면 못 찾는다', async () => {
    todo = `- [ ] 견적서 ⏳ ${DAY} <!-- at:15:30 -->\n`; const [r] = await at(t(15, 30)), ref = r.ref as never; todo = `- [ ] 새 줄\n${todo}`; expect(a.find(ref)?.t.line).toBe(1); todo = todo.replace('15:30', '17:00'); expect(a.find(ref)).toBeNull()
  })
})

describe('설정 읽기', () => {
  it('처음에는 일정 · 할 일 · 모음 · 습관 · 내 답 기다림이 맥과 폰에, 나머지는 맥에만', () => { const p = readPrefs(undefined); expect(Object.entries(p.kinds).filter(([, w]) => w.phone).map(([k]) => k).sort()).toEqual(['awaiting', 'day', 'event', 'habit', 'task']); expect(Object.values(p.kinds).every((w) => w.mac)).toBe(true); expect(p).toMatchObject({ event: 'cal', task: 0, dayAt: '09:00', quietPass: true }) })
  it('고친 칸만 얹고 이상한 값은 버린다', () => { const p = readPrefs({ kinds: { event: { phone: false }, 없는것: { mac: false } }, event: 7, dayAt: '25:00', google: 'off' }); expect(p.kinds.event).toEqual({ mac: true, phone: false }); expect(p.event).toBe('cal'); expect(p.dayAt).toBe('09:00'); expect(p.google).toBe('off'); expect('없는것' in p.kinds).toBe(false); expect(readPrefs({ event: 30 }, p)).toMatchObject({ event: 30, google: 'off' }); expect(readPrefs({ google: null }, p).google).toBeUndefined() })
  it('날을 넘는 글', () => { expect(eventBody({ start: t(23), end: t(1, 0, '2027-01-06'), allDay: false }, t(22, 50))).toBe('10분 뒤 시작 · 오후 11:00–오전 1:00'); expect(eventBody({ start: t(11, 30), end: t(12, 30), allDay: false }, t(10))).toBe('1시간 30분 뒤 시작 · 오전 11:30–오후 12:30') })
})
