import { describe, expect, it } from 'vitest'
import { addYmd, appendHabit, changeHabit, HABITS_HEAD, habitLines, habitsOn, parseHabitInput, parseHabits, patchHabits, type Habit, type HabitLog } from '../../src/core/habit'
import { cellAt, rowOf, statOf, suggestOf } from '../../src/core/habitStat'

const T = '2026-12-27'   // 일요일
const day = (n: number) => addYmd(T, -n)
const log = (h: string, days: number[], n = 1, x: Partial<HabitLog> = {}): HabitLog[] => days.map((d) => ({ d: day(d), h, n, ...x }))
const one = (md: string): Habit => parseHabits(md)[0]

describe('HB · 습관 설정의 줄', () => {
  const FULL = `- 아침 호흡: 2번 · 아침 · 묶음 아침 · 폴더 모임_독서 <!-- h:k3f9 -->
  - 왜: 하루를 차분하게 연다
  - 아주 작게: 호흡 1세트
  - 알림: 07:45 · 09:00 · 몸무게 뒤
  - 단계: 목 · 어깨
  - 시작: 2026-09-28
  - 끝: 모두 60번
  - 쉬기: 2026-10-01~2026-10-04 · 2026-11-02 · 2026-12-20~
  - 옛 이름: 호흡
  - 지난 설정: 2026-11-30까지 1번 · 월수금`
  it('읽고 그대로 다시 쓴다 — 못 알아본 말과 줄도 남는다', () => {
    expect(habitLines(one(FULL)).join('\n')).toBe(FULL); expect(one(FULL)).toMatchObject({ id: 'k3f9', goal: 2, when: '아침', group: '아침', after: '몸무게', total: 60, was: ['호흡'], past: [{ to: '2026-11-30', goal: 1, days: [1, 3, 5] }] })
    const odd = '- 물: 8잔 · 비싼 컵으로\n  - 메모: 사람이 적은 줄\n  - 알림: 언젠가'; expect(habitLines(one(odd)).join('\n')).toBe(odd)
    for (const l of ['- 가: 3일마다', '- 가: 매달 1,15일', '- 가: 달 2번', '- 가: 주 40쪽', '- 가: 90분 · 저녁']) expect(habitLines(one(l))).toEqual([l])
  })
  it('🔴 한 습관만 고친다 — 다른 줄과 사람이 적은 글은 한 글자도 안 바뀐다', () => {
    const md = `${HABITS_HEAD}- 가: 10분\n\n## 저녁에\n사람이 적은 글\n\n${FULL}\n- 나\n  - 왜: 그냥\n끝말\n`
    const next = patchHabits(md, 'k3f9', { ...one(FULL), why: '새 까닭' })!; expect(next).toBe(md.replace('하루를 차분하게 연다', '새 까닭'))
    expect(patchHabits(md, '나', null)).toBe(md.replace('- 나\n  - 왜: 그냥\n', '')); expect(patchHabits(md, '없음', null)).toBeNull(); expect(parseHabits(md).map((h) => h.name)).toEqual(['가', '아침 호흡', '나'])
    expect(parseHabits(appendHabit(md, one('- 다: 5분'))).map((h) => h.name)).toEqual(['가', '아침 호흡', '나', '다'])
  })
  it('한 줄 적기 — 때 · N일마다 · 단위', () => {
    expect(parseHabitInput('읽기 25분 월수금 저녁')).toMatchObject({ name: '읽기', goal: 25, days: [1, 3, 5], when: '저녁' }); expect(parseHabitInput('샴푸 3일마다')).toMatchObject({ name: '샴푸', every: 3 })
    expect(parseHabitInput('책 30쪽')).toMatchObject({ name: '책', goal: 30, word: '쪽' }); expect(parseHabitInput('아침 산책')).toMatchObject({ name: '아침 산책' }); expect(parseHabitInput('회고 달 2번')).toMatchObject({ per: 'month', goal: 2 })
  })
  it('줄을 깨는 글자는 들어가지 않는다', () => { expect(parseHabitInput('가\n- 나 <!-- h:zz -->')!.name).not.toMatch(/[\n<]/) })
})

describe('HB · 달성률', () => {
  it('🔴 오늘은 빼고 지난 28일을 센다. 작게 한 날도 한 날이다', () => {
    const h = one(`- 가\n  - 시작: ${day(60)}`), s = statOf(h, [...log('가', [0, 1, 3, 40]), ...log('가', [5], 0, { s: 1 })], T)
    expect(s.last).toEqual({ did: 3, of: 28 }); expect(s.prev).toEqual({ did: 1, of: 28 }); expect(cellAt(s, T)).toBe('x'); expect(cellAt(s, day(5))).toBe('s'); expect(cellAt(s, day(2))).toBe('.'); expect(s.cells).toHaveLength(91)
    expect(cellAt(statOf(h, [], T), T)).toBe('o')
  })
  it('쉬는 날 · 시작 전 · 끝난 뒤는 셈에서 빠진다', () => {
    expect(statOf(one(`- 가\n  - 시작: ${day(10)}`), [], T).last).toEqual({ did: 0, of: 10 }); expect(statOf(one(`- 가\n  - 시작: ${day(60)}\n  - 쉬기: ${day(20)}~${day(11)}`), [], T).last.of).toBe(18)
    expect(statOf(one(`- 가\n  - 시작: ${day(60)}\n  - 끝: ${day(15)}`), [], T)).toMatchObject({ last: { of: 14 }, ended: true, idle: false }); expect(statOf(one('- 가'), [], T).last.of).toBe(0)
  })
  it('🔴 목표를 바꿔도 지난 날은 그때 목표로 센다', () => {
    const old = one(`- 읽기: 10분 <!-- h:aa11 -->\n  - 시작: ${day(60)}`), logs = log('읽기', [1, 2, 3], 10), next = changeHabit(old, { goal: 40, days: [1] }, T)
    expect(next.past).toEqual([{ to: day(1), goal: 10, unit: 'min', per: 'day' }]); expect(statOf(next, logs, T).last).toEqual({ did: 3, of: 28 }); expect(habitsOn([next], logs, T)).toEqual([])
    expect(changeHabit(next, { goal: 50 }, T).past).toHaveLength(1); expect(changeHabit({ ...old, from: T }, { goal: 9 }, T).past).toBeUndefined()
  })
  it('🔴 이름을 바꿔도 기록이 이어진다 — 번호 없는 옛 줄까지', () => {
    const h = changeHabit(one(`- 읽기 <!-- h:aa11 -->\n  - 시작: ${day(60)}`), { name: '책 읽기' }, T); expect(h.was).toEqual(['읽기'])
    expect(statOf(h, [...log('읽기', [1]), ...log('책 읽기', [2], 1, { i: 'aa11' }), ...log('책 읽기', [3], 1, { i: 'other' })], T).last.did).toBe(2)
  })
  it('연속은 하루 빠져도 이어지고 이틀이면 끊긴다', () => {
    const h = one(`- 가\n  - 시작: ${day(60)}`); expect(statOf(h, log('가', [1, 2, 4, 5]), T).streak).toBe(4); expect(statOf(h, log('가', [1, 2, 5, 6]), T).streak).toBe(2); expect(statOf(h, log('가', [3, 4, 5]), T).streak).toBe(0); expect(statOf(h, log('가', [0, 2]), T).streak).toBe(2)
  })
  it('주 목표는 채운 주로 센다', () => {
    const h = one(`- 운동: 주 3번\n  - 시작: ${day(90)}`), s = statOf(h, [...log('운동', [7, 8, 9]), ...log('운동', [14, 15]), ...log('운동', [0, 1])], T)   // 지난주 셋 · 지지난주 둘
    expect(s.spans).toHaveLength(12); expect(s.spans!.slice(-2)).toBe('.x'); expect(s.last).toEqual({ did: 1, of: 4 }); expect(s.streak).toBe(1); expect(cellAt(s, day(7))).toBe('x')
    expect(rowOf(h, log('운동', [0, 1]), T)).toMatchObject({ value: 2, today: 1, done: false })
  })
  it('N일마다 · 매달 며칠 · 모두 채우면 끝', () => {
    const e = one(`- 샴푸: 3일마다\n  - 시작: ${day(6)}`); expect([6, 5, 4, 3, 2, 1, 0].map((n) => habitsOn([e], [], day(n)).length)).toEqual([1, 0, 0, 1, 0, 0, 1])
    expect(habitsOn([one('- 회고: 매달 31일')], [], '2026-11-30')).toHaveLength(1); expect(habitsOn([one('- 회고: 매달 31일')], [], '2026-12-30')).toHaveLength(0)
    const t = one(`- 가\n  - 시작: ${day(60)}\n  - 끝: 모두 3번`); expect(habitsOn([t], log('가', [1, 2, 3]), T)).toEqual([]); expect(statOf(t, log('가', [10, 11, 12]), T)).toMatchObject({ ended: true, last: { did: 3, of: 19 } })
  })
  it('네 주 비면 비어 있는 습관 — 만든 지 얼마 안 됐거나 쉬는 중이면 아니다', () => {
    expect(statOf(one(`- 가\n  - 시작: ${day(60)}`), log('가', [40]), T).idle).toBe(true); expect(statOf(one(`- 가\n  - 시작: ${day(3)}`), [], T).idle).toBe(false); expect(statOf(one(`- 가\n  - 시작: ${day(60)}\n  - 쉬기: ${day(2)}~`), [], T).idle).toBe(false); expect(statOf(one(`- 가\n  - 시작: ${day(60)}`), log('가', [0]), T).idle).toBe(false)
  })
  it('제안은 한 주에 하나 — 전에 하던 것, 줄일 수 있는 것부터', () => {
    const md = `- 가\n  - 시작: ${day(80)}\n- 운동: 20분\n  - 시작: ${day(80)}\n- 새것\n  - 시작: ${day(3)}`, rows = parseHabits(md).map((h) => rowOf(h, [...log('운동', [50], 20), ...log('가', [30])], T))
    expect(suggestOf(rows, T, {})).toEqual({ key: '운동', name: '운동', since: day(50), cut: 5 }); expect(suggestOf(rows, T, { 운동: day(3) })).toBeNull(); expect(suggestOf(rows, T, { 운동: day(9) })).toMatchObject({ key: '가' }); expect(suggestOf(rows, T, { 운동: day(9), 가: day(9) })).toBeNull()
  })
})
