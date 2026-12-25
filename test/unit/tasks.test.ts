import { describe, expect, it } from 'vitest'
import { INBOX_ID } from '../../src/core/day'
import { bucketOf, countsOf, dayGroups, dayOf, findTasks, inList, isLate, sectionsOf, spanTitle, weekOf, type TaskRow, type TasksData } from '../../src/core/tasks'
import { parseTodo, setMetaLine, splitMeta } from '../../src/core/todo'
import type { TodoItem } from '../../src/core/types'

const D = '2026-12-21'   // 월요일
let n = 0
const row = (o: Partial<TaskRow>): TaskRow => ({ botId: 'a', folder: 'A', line: n++, title: 't', desc: '', memo: '', min: 25, first: '', done: false, ...o })

describe('TS · 나중으로 미룬 표식', () => {
  it('읽고 다시 쓰면 같은 줄이고, 떼면 사라진다', () => {
    const l = '- [ ] 읽을 책: 두 권 📅 2026-12-24 <!-- someday --> <!-- ak:x1 -->'
    expect(parseTodo(l)[0]).toMatchObject({ title: '읽을 책', desc: '두 권', someday: true, ak: 'x1' }); expect(setMetaLine(l, 0, {})).toBe(l)
    expect(setMetaLine(l, 0, { someday: undefined })).toBe('- [ ] 읽을 책: 두 권 📅 2026-12-24 <!-- ak:x1 -->')
    expect(splitMeta('가 📅 2026-12-24 ⏳ 2026-12-21 ✅ 2026-12-21 <!-- someday --> <!-- at:09:00 --> <!-- gcal:a --> <!-- t:abcdefgh --> <!-- ak:b --> <!-- note:c --> <!-- bot -->').text).toBe('가')
  })
})
describe('TS · 목록 가르기', () => {
  it('할 날이 마감을 이기고, 날짜가 없으면 «언제든», 미뤘으면 «언젠가»', () => {
    expect([{ sched: D }, { due: '2026-12-19' }, { due: '2026-12-19', sched: '2026-12-25' }, { due: '2026-12-30' }, {}, { someday: true, due: D }, { done: true, sched: D }].map((x) => bucketOf(row(x), D))).toEqual(['today', 'today', 'soon', 'soon', 'any', 'someday', 'done'])
    expect(isLate(row({ sched: '2026-12-20' }), D)).toBe(true); expect(isLate(row({ sched: D, due: '2026-12-01' }), D)).toBe(false)
  })
  it('폴더를 안 정한 줄은 «언제든» 이 아니라 «인박스» 에 선다', () => {
    const i = row({ botId: INBOX_ID }); expect(inList(i, 'inbox', D)).toBe(true); expect(inList(i, 'any', D)).toBe(false); expect(inList(row({ botId: INBOX_ID, sched: D }), 'today', D)).toBe(true); expect(inList(row({ botId: INBOX_ID, someday: true }), 'inbox', D)).toBe(false)
  })
  it('밀린 수와 오늘 수를 따로 센다', () => { expect(countsOf([row({ sched: D }), row({ sched: '2026-12-01' }), row({}), row({ botId: INBOX_ID }), row({ someday: true }), row({ due: '2027-01-01' }), row({ done: true, sched: D })], D)).toEqual({ inbox: 1, today: 1, late: 1, soon: 1, any: 1, someday: 1 }) })
})
describe('TS · 묶음', () => {
  it('오늘 — 시간을 안 정한 일 · 정한 일 · 이번 주, 밀린 일은 빠진다', () => {
    const s = sectionsOf([row({ title: '밀림', sched: '2026-12-20', at: 600 }), row({ title: '오후', sched: D, at: 900 }), row({ title: '오전', sched: D, at: 600 }), row({ title: '그냥', sched: D }), row({ title: '토', sched: '2026-12-26' }), row({ title: '일', sched: '2026-12-27' })], 'today', D)
    expect(s.map((x) => [x.key, x.rows.map((r) => r.title)])).toEqual([['loose', ['그냥']], ['timed', ['오전', '오후']], ['week', ['토']]])
  })
  it('예정 — 내일 · 두 주 안은 날마다 · 그 뒤는 달로', () => {
    const s = sectionsOf([row({ due: '2027-03-02' }), row({ sched: '2026-12-22' }), row({ sched: '2026-12-24' }), row({ sched: '2027-03-01' })], 'soon', D)
    expect(s.map((x) => x.title)).toEqual(['내일', '12월 24일(목)', '2027년 3월']); expect(s[2].rows.map((r) => r.sched ?? r.due)).toEqual(['2027-03-01', '2027-03-02'])
  })
  it('찾기 — 낱말이 다 있어야 하고 열린 것이 먼저', () => { expect(findTasks([row({ title: '강의안 끝', done: true }), row({ title: '강의안', folder: '디캠프' }), row({ title: '메모' })], '강의').map((t) => t.title)).toEqual(['강의안', '강의안 끝']); expect(findTasks([row({ title: '강의안', folder: '디캠프' })], '디캠 강의')).toHaveLength(1); expect(findTasks([row({})], ' ')).toEqual([]) })
})
describe('TS · 한 주', () => {
  it('일요일부터 이레, 달이 걸치면 둘 다 적는다', () => {
    const w = weekOf('2027-01-01'); expect([w[0], w[6]]).toEqual(['2026-12-27', '2027-01-02']); expect(spanTitle(w)).toBe('2026년 12월 – 2027년 1월'); expect(spanTitle(weekOf('2026-12-16'))).toBe('2026년 12월'); expect(spanTitle([D])).toBe('2026년 12월')
  })
  it('하루만 떼면 그날 할 일과 그날 일정만 온다', () => {
    const d: TasksData = { day: D, todos: [row({ sched: D }), row({ sched: '2026-12-22', title: '내일 것' })], proposals: [], folders: [], days: [{ day: '2026-12-22', events: [{ id: 'e', title: '회의', from: 0, to: 60 }] }], cal: { state: 'ok' } }
    const x = dayOf(d, '2026-12-22'); expect(x.todos.map((t) => t.title)).toEqual(['내일 것']); expect(x.cal.events).toHaveLength(1); expect(dayOf(d, D).cal.events).toEqual([])
  })
})

describe('폴더의 할 일 칸 묶음', () => {
  const t = (title: string, x: Partial<TodoItem> = {}) => ({ t: { title, desc: '', section: '', line: 0, done: false, ...x } as TodoItem })
  it('날짜 있는 열린 일만 오늘(밀린 것까지) · 이번 주 · 그 뒤로 — 시각이 이른 것 먼저', () => {
    // 2026-12-28 은 월요일
    const g = dayGroups([t('가', { sched: '2026-12-28', at: '14:00' }), t('나', { sched: '2026-12-28', at: '09:30' }), t('다', { due: '2026-12-27' }), t('라', { sched: '2026-12-30' }), t('마', { due: '2027-01-20' }), t('바'), t('사', { sched: '2026-12-28', done: true }), t('아', { due: '2026-12-28', proposed: true }), { ...t('자', { sched: '2026-12-28' }), rel: '강의안.md' }], '2026-12-28')
    expect(g.map((x) => [x.title, x.rows.map((r) => r.t.title).join('')])).toEqual([['오늘', '다나가자'], ['이번 주', '라'], ['그 뒤', '마']])
  })
  it('토요일에는 이번 주가 비고, 할 날이 마감을 이긴다', () => {
    const g = dayGroups([t('가', { sched: '2026-12-27', due: '2026-12-26' })], '2026-12-26')
    expect(g.map((x) => x.key)).toEqual(['later'])
  })
})
