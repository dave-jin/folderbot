import { describe, expect, it } from 'vitest'
import { HABITS_HEAD, formatHabit, habitsForFolder, habitsOn, parseHabitInput, parseHabits, readHabitLog, tickAmount, weekStart } from '../../src/core/habit'

const MON = '2026-12-21'
describe('DY · 습관', () => {
  it('파일 한 줄을 읽고 그대로 다시 쓴다 — 머리말의 보기는 습관이 아니다', () => {
    expect(parseHabits(HABITS_HEAD)).toEqual([])
    for (const l of ['- 스트레칭', '- 읽기: 25분 · 월수금 · 폴더 모임_독서', '- 운동: 주 3번', '- 영어: 주 240분']) expect(formatHabit(parseHabits(l)[0])).toBe(l)
    expect(parseHabits('- 가\n- 가: 10분')).toHaveLength(1)
  })
  it('한 줄 적기 — 분 · 번 · 한 주 · 요일', () => {
    expect(parseHabitInput('읽기 25분')).toMatchObject({ name: '읽기', goal: 25, unit: 'min', per: 'day' })
    expect(parseHabitInput('운동 주 3번')).toMatchObject({ name: '운동', goal: 3, unit: 'rep', per: 'week' })
    expect(parseHabitInput('영어 15분 월수금')).toMatchObject({ name: '영어', goal: 15, days: [1, 3, 5] })
    expect(parseHabitInput('아침 산책')).toMatchObject({ name: '아침 산책', goal: 1, unit: 'rep' })
    expect(parseHabitInput('  ')).toBeNull()
  })
  it('하루 목표는 오늘만, 한 주 목표는 월요일부터 더하고 되돌리기는 뺀다', () => {
    const defs = parseHabits('- 읽기: 25분\n- 운동: 주 3번\n- 글: 수')
    const log = readHabitLog(['{"d":"2026-12-20","h":"읽기","n":25}', `{"d":"${MON}","h":"읽기","n":25}`, `{"d":"${MON}","h":"읽기","n":-10}`, '{"d":"2026-12-20","h":"운동","n":1}', `{"d":"${MON}","h":"운동","n":1}`, '{쓰다 만'].join('\n'))
    const v = habitsOn(defs, log, MON)
    expect(v.map((h) => [h.name, h.value, h.done])).toEqual([['읽기', 15, false], ['운동', 1, false]])
    expect(habitsOn(defs, log, '2026-12-23').map((h) => h.name)).toEqual(['읽기', '운동', '글'])
    expect(weekStart('2026-12-20')).toBe('2026-12-14')
  })
  it('누르면 채우고, 다 한 것을 누르면 오늘 것만 뺀다', () => {
    const v = (md: string, log = '') => habitsOn(parseHabits(md), readHabitLog(log), MON)[0]
    expect(tickAmount(v('- 가: 25분'))).toBe(25); expect(tickAmount(v('- 가: 주 240분'))).toBe(25); expect(tickAmount(v('- 가: 2번'))).toBe(1)
    expect(tickAmount(v('- 가', `{"d":"${MON}","h":"가","n":1}`))).toBe(-1)
  })
  it('폴더 이름이 같은 습관만 고른다', () => {
    expect(habitsForFolder(parseHabits('- 읽기: 25분 · 폴더 모임_독서\n- 가'), ['모임_독서', undefined]).map((h) => h.name)).toEqual(['읽기'])
  })
})
