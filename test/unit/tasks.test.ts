import { describe, expect, it } from 'vitest'
import { INBOX_ID } from '../../src/core/day'
import { bucketOf, bySection, dayGroups, dayOf, findTasks, idsOf, isLate, planGroups, somedayGroups, spanTitle, todayLeft, todayParts, weekOf, type TaskRow, type TasksData } from '../../src/core/tasks'
import type { TodayData } from '../../src/core/day'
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
})
describe('TS · 묶음', () => {
  it('계획 — 인박스 · 밀린 일 · 날짜를 정한 일 · 폴더마다 · 완료한 일 차례, 오늘 할 일과 언젠가는 여기 안 선다', () => {
    const l = [row({ title: '폴더 나', botId: 'b', folder: 'B' }), row({ title: '폴더 가' }), row({ title: '인', botId: INBOX_ID }), row({ title: '늦음', due: '2026-12-01' }), row({ title: '오늘', sched: D }), row({ title: '모레', sched: '2026-12-23' }), row({ title: '언젠가', someday: true, due: '2026-12-01' }), row({ title: '끝', done: true, doneAt: D }), row({ title: '모르는 폴더', botId: 'z', folder: 'Z' }), row({ title: '인박스 모레', botId: INBOX_ID, sched: '2026-12-22' })]
    const g = planGroups(l, D, ['a', 'b']); expect(g.map((x) => [x.key, x.rows.map((r) => r.title).join()])).toEqual([['inbox', '인'], ['late', '늦음'], ['dated', '인박스 모레,모레'], ['f:a', '폴더 가'], ['f:b', '폴더 나'], ['f:z', '모르는 폴더'], ['done', '끝']])
    expect(planGroups(l, D, ['b', 'a']).filter((x) => x.kind === 'folder').map((x) => x.botId)).toEqual(['b', 'a', 'z'])
    // 어느 줄도 빠지거나 두 번 서지 않는다 — 찾을 때는 오늘 것까지 모두 보인다
    expect(planGroups(l, D, [], true).flatMap((x) => x.rows).sort((a, b) => a.line - b.line)).toEqual(l); expect(planGroups([], D, [])).toEqual([])
  })
  it('SD · 언젠가 — 미룬 것만, 인박스 먼저 그다음 왼쪽 목록 차례의 폴더. 끝낸 것과 안 미룬 것은 안 선다', () => {
    const l = [row({ title: '나', botId: 'b', folder: 'B', someday: true }), row({ title: '가', someday: true, due: '2026-12-01' }), row({ title: '인', botId: INBOX_ID, someday: true }), row({ title: '그냥' }), row({ title: '끝', someday: true, done: true })]
    expect(somedayGroups(l, D, ['b', 'a']).map((x) => [x.key, x.kind, x.rows.map((r) => r.title).join()])).toEqual([['s:inbox', 'inbox', '인'], ['s:b', 'folder', '나'], ['s:a', 'folder', '가']]); expect(somedayGroups([row({})], D, [])).toEqual([])
    // 두 탭을 합치면 한 줄도 빠지거나 겹치지 않는다
    expect([...planGroups(l, D, []), ...somedayGroups(l, D, [])].flatMap((x) => x.rows).sort((a, b) => a.line - b.line)).toEqual(l)
  })
  it('오늘 — 밀린 일은 따로, 시각을 안 정한 일과 정한 일. 수와 시간은 남은 것만 센다', () => {
    const l = [row({ title: '밀림', sched: '2026-12-20', at: 600, min: 90 }), row({ title: '오후', sched: D, at: 900, min: 60 }), row({ title: '오전', sched: D, at: 600, min: 30 }), row({ title: '그냥', sched: D, min: 10 }), row({ title: '마감만', due: D, at: 700, min: 5 }), row({ title: '오늘 끝', sched: D, done: true, doneAt: D, min: 45 }), row({ title: '어제 끝', sched: D, done: true, doneAt: '2026-12-20' }), row({ title: '토', sched: '2026-12-26' }), row({ title: '날짜 없이 끝', done: true, doneAt: D })]
    const p = todayParts(l, D); expect([p.late, p.loose, p.timed].map((x) => x.map((r) => r.title).join())).toEqual(['밀림', '마감만,그냥,오늘 끝', '오전,오후']); expect([p.left, p.min]).toEqual([4, 105])
    expect(todayLeft({ day: D, todos: [row({ sched: D }), row({ sched: '2026-12-20' }), row({ sched: D, done: true })] as TodayData['todos'] })).toBe(1); expect(todayLeft(null)).toBe(0)
  })
  it('섹션 — 맨 앞의 «할 일» 은 목록 그 자체이고, 빈 섹션과 모르는 섹션도 잃지 않는다', () => {
    const l = [row({ title: '가', section: '할 일' }), row({ title: '나', section: '준비' }), row({ title: '다', section: '없어진 섹션' }), row({ title: '라' })]
    expect(bySection(l, ['할 일', '준비', '당일']).map((x) => [x.name, x.rows.map((r) => r.title).join('')])).toEqual([['', '가다라'], ['준비', '나'], ['당일', '']]); expect(bySection(l)).toEqual([{ name: '', rows: l }])
  })
  it('같은 폴더에 제목이 같은 줄이 둘이면 서로 다른 이름을 갖는다', () => { const l = [row({ title: '가' }), row({ title: '가' }), row({ title: '가', botId: 'b' }), row({ title: '가', rel: '메모.md' })]; expect(new Set(idsOf(l).values()).size).toBe(4) })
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
