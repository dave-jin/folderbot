import { describe, expect, it } from 'vitest'
import { blocksOf, clockWord, gapOf, nearPicks, nextIn, saturday, spanOf, threeWeeks, tidyList, quickDays, tidyWhy } from '../../src/core/phoneTodo'
import { addDays, type CalEvent, type DayTodo } from '../../src/core/day'
import type { TaskRow } from '../../src/core/tasks'

const D = '2026-12-28'   // 월요일
const row = (title: string, o: Partial<TaskRow> = {}): TaskRow => ({ botId: 'a', folder: '가', line: 1, title, desc: '', memo: '', first: '', min: 30, done: false, ...o } as TaskRow)
const ev = (title: string, from: number, to: number, o: Partial<CalEvent> = {}): CalEvent => ({ id: title, title, from, to, allDay: false, ...o } as CalEvent)

describe('지금 어떤 틈인가', () => {
  const l = blocksOf([row('글 다듬기', { at: 1020 }), row('끝낸 일', { at: 600, done: true })] as DayTodo[], [ev('미팅', 840, 900), ev('휴가', 0, 1440, { allDay: true })])
  it('종일 일정과 끝낸 일은 안 센다', () => expect(l.map((b) => b.title)).toEqual(['미팅', '글 다듬기']))
  it('다음 것까지 빈 시간', () => expect(gapOf(l, 640)).toEqual({ k: 'free', min: 200, title: '미팅', at: 840 }))
  it('하는 중이면 언제 끝나는지', () => { expect(gapOf(l, 840)).toEqual({ k: 'busy', title: '미팅', to: 900 }); expect(gapOf(l, 900)).toMatchObject({ k: 'free', title: '글 다듬기' }) })
  it('겹치면 늦게 끝나는 것', () => expect(gapOf([...l, { id: 'x', title: '긴 것', from: 830, to: 960, ev: true }], 850)).toMatchObject({ title: '긴 것' }))
  it('뒤에 아무것도 없다', () => { expect(gapOf(l, 1100)).toEqual({ k: 'clear', any: true }); expect(gapOf([], 600)).toEqual({ k: 'clear', any: false }) })
  it('띠는 9시부터 21시, 밖에 있으면 넓힌다', () => { expect(spanOf(l)).toEqual({ from: 540, to: 1260 }); expect(spanOf([...l, { id: 'x', title: '', from: 420, to: 480, ev: true }, { id: 'y', title: '', from: 1300, to: 1435, ev: true }])).toEqual({ from: 360, to: 1440 }) })
  it('말로 하는 시각', () => { expect(clockWord(840)).toBe('14시'); expect(clockWord(870)).toBe('14시 30분') })
})
describe('무엇을 정하나', () => {
  const l = [row('인박스', { botId: 'inbox' }), row('미룬 인박스', { botId: 'inbox', someday: true }), row('어제', { sched: '2026-12-27' }), row('더 전', { due: '2026-12-20' }), row('오늘', { sched: D }), row('목요일', { sched: '2026-12-31' }), row('화요일', { due: '2026-12-29' }), row('중요', { flag: true }), row('그냥')]
  it('오래 밀린 일부터, 그다음 날짜 없는 인박스', () => { expect(tidyList(l, D).map((t) => t.title)).toEqual(['더 전', '어제', '인박스']); expect(tidyList(l, D, 'late').map((t) => t.title)).toEqual(['더 전', '어제']) })
  it('앞뒤로 가까운 날부터 셋, 모자라면 중요한 일', () => { expect(nearPicks(l, D).map((t) => t.title)).toEqual(['화요일', '어제', '목요일']); expect(nearPicks(l, D, 5).map((t) => t.title)).toEqual(['화요일', '어제', '목요일', '더 전', '중요']); expect(nearPicks(l, D, 1)).toHaveLength(1) })
  it('폴더의 가까운 날', () => { expect(nextIn(l, 'a', D)).toBe('2026-12-29'); expect(nextIn(l, 'b', D)).toBeUndefined() })
})
describe('날짜 창', () => {
  it('월요일부터 세 주', () => { const w = threeWeeks('2026-12-30'); expect(w[0]).toBe('2026-12-28'); expect(w).toHaveLength(21); expect(threeWeeks('2027-01-03')[0]).toBe('2026-12-28') })
  it('토요일', () => { expect(saturday(D)).toBe('2027-01-02'); expect(saturday('2027-01-02')).toBe('2027-01-09'); expect(saturday('2027-01-03')).toBe('2027-01-09') })
  it('큰 단추 넷 — 날이 겹치지 않는다', () => {
    expect(quickDays(D).map(([n, d]) => `${n} ${d}`)).toEqual(['오늘 2026-12-28', '내일 2026-12-29', '토요일 2027-01-02', '다음 주 2027-01-04'])
    expect(quickDays('2027-01-01')[2]).toEqual(['일요일', '2027-01-03']); expect(quickDays('2027-01-03')[3]).toEqual(['다음 주', '2027-01-10'])
    for (let i = 0; i < 14; i++) { const l = quickDays(addDays(D, i)).map(([, d]) => d); expect(new Set(l).size, l.join()).toBe(4) }
  })
  it('왜 여기 있나', () => {
    const f = (d: string) => d.slice(5)
    expect(tidyWhy(row('ㄱ', { sched: '2026-12-25' }), D, f)).toBe('12-25에 하기로 했던 일이에요'); expect(tidyWhy(row('ㄱ', { due: '2026-12-25' }), D, f)).toBe('12-25이 마감이었어요'); expect(tidyWhy(row('ㄱ', { botId: 'inbox' }), D, f)).toBe('프로젝트 없이 적어 둔 일이에요')
  })
})
