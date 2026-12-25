import { describe, expect, it } from 'vitest'
import { WHOLE, busyOf, joinDesc, readTask, addDays, clashes, freeSlots, layoutCols, looseOf, nextDay, nowTodo, onDay, readAdd, readDesc, setMin, toDayTodo, toMin, type DayTodo, clashOf, nearFree } from '../../src/core/day'
import { editLine, newTodoId, parseTodo, setMetaLine, toggleLine } from '../../src/core/todo'

const D = '2026-12-21'
const todo = (o: Partial<DayTodo>): DayTodo => ({ botId: 'a', folder: 'A', line: 0, title: 't', desc: '', memo: '', min: 25, first: '', done: false, ...o })

describe('DY · 할 일 줄의 할 날 · 시각 표식', () => {
  it('할 날 · 시각 · 캘린더 표식을 읽고, 다시 쓰면 같은 줄이 된다', () => {
    const l = '- [ ] 강의안: 다듬기 — 약 40분 📅 2026-12-24 ⏳ 2026-12-21 <!-- at:14:00 --> <!-- gcal:abc123 --> <!-- ak:x1 -->'
    const [t] = parseTodo(l)
    expect(t).toMatchObject({ title: '강의안', desc: '다듬기 — 약 40분', due: '2026-12-24', sched: D, at: '14:00', gcal: 'abc123', ak: 'x1' })
    expect(setMetaLine(l, t.line, {})).toBe(l)
  })
  it('시각을 떼면 시각과 캘린더 표식만 사라진다', () => {
    const l = '- [ ] 강의안: 다듬기 ⏳ 2026-12-21 <!-- at:14:00 --> <!-- gcal:abc123 -->'
    expect(setMetaLine(l, 0, { at: undefined, gcal: undefined })).toBe('- [ ] 강의안: 다듬기 ⏳ 2026-12-21')
  })
  it('할 날이 없는 옛 줄은 한 글자도 안 바뀐다', () => {
    for (const l of ['- [ ] 가: 나 📅 2026-12-24 <!-- ak:x --> <!-- bot -->', '- [x] 가 ✅ 2026-12-20', '- [ ] 가 🔁 every week']) expect(setMetaLine(l, 0, {})).toBe(l)
  })
})

describe('CS · 줄마다 바뀌지 않는 번호', () => {
  it('번호 표식을 읽고 다시 쓰면 같은 줄이 된다', () => {
    const l = '- [ ] 강의안: 다듬기 ⏳ 2026-12-28 <!-- at:10:00 --> <!-- gcal:ev1 --> <!-- t:a1b2c3d4 -->'
    expect(parseTodo(l)[0]).toMatchObject({ title: '강의안', desc: '다듬기', id: 'a1b2c3d4', gcal: 'ev1', at: '10:00' })
    expect(setMetaLine(l, 0, {})).toBe(l)
  })
  it('끝냄 · 고치기를 해도 번호가 남는다', () => {
    expect(parseTodo(editLine('- [ ] 가 <!-- t:a1b2c3d4 -->', 0, '나', ''))[0]).toMatchObject({ title: '나', id: 'a1b2c3d4' })
    expect(parseTodo(toggleLine('- [ ] 가 <!-- t:a1b2c3d4 -->', 0, true, '2026-12-28'))[0]).toMatchObject({ title: '가', id: 'a1b2c3d4', doneAt: '2026-12-28' })
  })
  it('새 번호는 읽을 수 있는 모양이고 서로 다르다', () => {
    const ids = Array.from({ length: 200 }, newTodoId)
    expect(new Set(ids).size).toBe(200)
    for (const id of ids) expect(parseTodo(`- [ ] 가 <!-- t:${id} -->`)[0].id).toBe(id)
  })
  it('걸리는 시간만 바꾼다', () => {
    expect(setMin('표 하나 더 — 약 40분 · 첫 행동: 열기', 60)).toBe('표 하나 더 — 약 60분 · 첫 행동: 열기')
    expect(setMin('약 1시간 반 걸림', 45)).toBe('약 45분 걸림')
    expect(setMin('', 45)).toBe('약 45분'); expect(setMin('메모', 90)).toBe('메모 — 약 90분')
    expect(readDesc(setMin('메모', 90)).min).toBe(90)
  })
})

describe('DY · 오늘 서는 일', () => {
  const t = (o: object) => ({ done: false, ...o }) as Parameters<typeof onDay>[0]
  it('할 날이 마감을 이긴다 — 내일로 미루면 마감이 지났어도 오늘 안 뜬다', () => {
    expect(onDay(t({ due: '2026-12-20' }), D)).toBe(true)
    expect(onDay(t({ due: '2026-12-20', sched: '2026-12-22' }), D)).toBe(false)
    expect(onDay(t({ sched: '2026-12-19' }), D)).toBe(true)
    expect(onDay(t({}), D)).toBe(false)
    expect(onDay(t({ sched: D, someday: true }), D)).toBe(false)   // 나중으로 미룬 일은 오늘에 안 선다
  })
  it('제안은 안 서고, 끝낸 것은 오늘 끝낸 것만 남는다', () => {
    expect(onDay(t({ due: D, proposed: true }), D)).toBe(false)
    expect(onDay(t({ due: D, done: true, doneAt: D }), D)).toBe(true)
    expect(onDay(t({ due: '2026-12-20', done: true, doneAt: '2026-12-20' }), D)).toBe(false)
  })
  it('설명에서 분과 첫 행동을 읽는다', () => {
    expect(readDesc('초안 다듬기 — 약 40분 · 첫 행동: 파일 열기')).toEqual({ min: 40, first: '파일 열기', memo: '초안 다듬기' })
    expect(readDesc('약 1시간 반 · 자료')).toMatchObject({ min: 90, memo: '자료' })
    expect(readDesc('')).toEqual({ min: 25, first: '', memo: '' })
  })
  it('지난 날의 시각은 오늘 시간표에 쓰지 않는다', () => {
    const [x] = parseTodo('- [ ] 가 ⏳ 2026-12-20 <!-- at:14:00 -->')
    expect(toDayTodo(x, 'a', 'A', D).at).toBeUndefined(); expect(toDayTodo(x, 'a', 'A', D).wasAt).toBe(toMin(x.at))   // 옮겼다 되돌릴 때 돌려놓을 시각
  })
  it('지금 할 일은 시각이 된 일 · 마감 차례 · 뒤에 잡은 일 순이고, 다른 일 보기는 끝에서 처음으로 돈다', () => {
    const l = [todo({ title: '다', due: '2026-12-25' }), todo({ title: '나', due: D }), todo({ title: '가', at: 600 }), todo({ title: '끝', done: true, at: 500 })]
    expect([0, 1, 2, 3].map((i) => nowTodo(l, 600, i)!.title)).toEqual(['가', '나', '다', '가'])
    expect([0, 1, 2].map((i) => nowTodo(l, 480, i)!.title)).toEqual(['나', '다', '가'])   // 두 시간 뒤 일은 아직 «지금» 이 아니다
    expect(looseOf(l).map((x) => x.title)).toEqual(['나', '다'])
    expect(nowTodo([], 600)).toBeNull()
  })
})

describe('DY · 빈 시간과 시간표', () => {
  const ev = (from: number, to: number, o = {}) => ({ id: `${from}`, title: 'e', from, to, ...o })
  it('빈 자리마다 하나씩, 지금 뒤로만', () => {
    const busy = busyOf([todo({ at: 600, min: 60 })], [ev(780, 840), ev(0, 0, { allDay: true }), ev(900, 1100, { free: true })])
    expect(freeSlots(busy, 30, 9 * 60 + 7)).toEqual([555, 660, 840])
    expect(freeSlots([], 25, 21 * 60)).toEqual([])
    expect(clashes(busy, 570, 30)).toBe(false); expect(clashes(busy, 571, 30)).toBe(true)
  })
  it('옮기는 줄 자신은 막는 것으로 세지 않는다', () => {
    expect(busyOf([todo({ at: 600, line: 3 })], [], { botId: 'a', line: 3 })).toEqual([])
  })
  it('겹치면 나란히, 넘치면 묶는다 — 빠지는 것이 없다', () => {
    const items = Array.from({ length: 5 }, (_, i) => ev(600, 660, { id: `x${i}` }))
    const r = layoutCols(items, 20, 3)
    expect(r.placed.map((p) => p.col)).toEqual([0, 1]); expect(r.more[0].items).toHaveLength(3)
    const two = layoutCols([ev(600, 660), ev(660, 700)], 20, 3); expect(two.placed.every((p) => p.cols === 1)).toBe(true)
  })
  it('시간표는 0시부터 24시까지다', () => { expect(WHOLE).toEqual({ from: 0, to: 1440 }) })
  it('달을 넘어간다', () => { expect(nextDay('2026-12-31')).toBe('2027-01-01') })
})

describe('DY · 할 일 적기', () => {
  const now = new Date(2026, 11, 21, 10)
  it('아무 말이 없으면 오늘 · 날짜 말은 할 날 · «까지» 는 마감', () => {
    expect(readAdd('우유 사기', now)).toEqual({ text: '우유 사기', sched: D })
    expect(readAdd('우유 사기 내일', now)).toEqual({ text: '우유 사기', sched: '2026-12-22' })
    expect(readAdd('강의안 12/24까지', now)).toEqual({ text: '강의안', sched: D, due: '2026-12-24' })
    expect(readAdd('전화 내일 14:30', now)).toEqual({ text: '전화', sched: '2026-12-22', at: 870 })
  })
  it('한 줄에서 날 · 시각 · 걸리는 시간 · 폴더를 읽는다 — 앞과 끝에서만', () => {
    expect(readTask('내일 3시 견적서 보내기 30분 #자문', now)).toEqual({ text: '견적서 보내기', day: '2026-12-22', at: 900, min: 30, tag: '자문' })
    expect(readTask('견적서 보내기 내일 오전 9시 반', now)).toEqual({ text: '견적서 보내기', day: '2026-12-22', at: 570 })
    expect(readTask('강의안 고치기 1시간 반 12/24까지', now)).toEqual({ text: '강의안 고치기', min: 90, due: '2026-12-24' })
    expect(readTask('다음 주 월 10시 회의 준비', now)).toEqual({ text: '회의 준비', day: '2026-12-28', at: 600 })
    expect(readTask('밤 11시 백업', now)).toMatchObject({ at: 1380 }); expect(readTask('전화 새벽 5시', now)).toMatchObject({ at: 300 }); expect(readTask('전화 5시', now)).toMatchObject({ at: 1020 })
  })
  it('제목에 든 숫자와 날짜는 그대로 둔다', () => {
    for (const x of ['매일 30분 걷기 계획 짜기', '3월 2일 행사 준비', '3시간짜리 영상 자르기', '2026 결산', '회의실 3', '약 하나 사기', '25시 편의점 가기']) expect(readTask(x, now)).toEqual({ text: x })
    expect(readTask('내일 3시', now).text).not.toBe('')
  })
  it('설명을 풀었다 다시 지어도 뜻이 같다', () => {
    for (const x of ['초안 다듬기 — 약 40분 · 첫 행동: 파일 열기', '약 25분', '첫 행동: 열기', '메모만', '']) { const r = readDesc(x); expect(joinDesc(r.memo, r.first, /약/.test(x) ? r.min : null)).toBe(x) }
    expect(addDays('2026-12-31', 3)).toBe('2027-01-03')
  })
  it('날짜 말만 쓴 줄은 제목이다', () => { expect(readAdd('내일', now)).toEqual({ text: '내일', sched: D }) })
})

describe('CS · 겹칠 때', () => {
  const busy = [{ from: 780, to: 840 }, { from: 855, to: 900 }]
  it('가까운 빈 시각을 권한다 — 지금보다 앞은 권하지 않는다', () => {
    expect(nearFree(busy, 810, 30, 600)).toBe(750); expect(nearFree(busy, 810, 30, 760)).toBe(900); expect(nearFree(busy, 840, 15, 600)).toBe(840); expect(nearFree([{ from: 0, to: 1440 }], 600, 30, 0)).toBeNull()
  })
  it('무엇과 겹치는지 이름을 준다 — 종일과 «한가함» 은 빼고', () => {
    const ev = (o: object) => ({ id: 'e', title: '회의', from: 780, to: 840, ...o })
    expect(clashOf([], [ev({})], { botId: 'a', line: 1, at: 810, min: 30 })).toBe('회의'); expect(clashOf([], [ev({ free: true }), ev({ allDay: true })], { botId: 'a', line: 1, at: 810, min: 30 })).toBe('')
  })
})
