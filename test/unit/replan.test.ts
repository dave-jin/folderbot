import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../../src/core/day'
import { PLAN_HEAD, PLAN_RULE, isMissed, planLate, readPlanRule, type Late } from '../../src/core/replan'

const T = '2026-12-28'   // 월요일
const L = (key: string, o: Partial<Late> = {}): Late => ({ key, title: key, min: 60, timed: true, sched: '2026-12-21', n: 0, ...o })
const go = (late: Late[], ev: [string, Partial<CalEvent>][] = [], o: { now?: number; fixed?: { day: string; at?: number; min: number }[]; rule?: Partial<typeof PLAN_RULE>; today?: string } = {}) => {
  const m = new Map<string, CalEvent[]>(); for (const [d, e] of ev) m.set(d, [...(m.get(d) ?? []), { id: 'e', title: 'e', from: 0, to: 0, ...e }])
  return planLate({ late, fixed: o.fixed ?? [], events: m, today: o.today ?? T, now: o.now ?? 230, rule: { ...PLAN_RULE, ...o.rule } })
}
describe('RL · 밀린 일 다시 잡기', () => {
  it('무엇이 밀렸나', () => {
    const f = (o: object, now = 700) => isMissed({ min: 30, ...o }, T, now)
    expect(f({ sched: '2026-12-27' })).toBe(true); expect(f({ due: '2026-12-27' })).toBe(true); expect(f({ sched: '2026-12-29', due: '2026-12-20' })).toBe(false)
    expect(f({ sched: T })).toBe(false); expect(f({ sched: T, at: 600 })).toBe(true); expect(f({ sched: T, at: 680 })).toBe(false); expect(f({})).toBe(false)
  })
  it('마감 → 중요 → 오래된 차례로, 일정과 정해 둔 일을 비켜서', () => {
    const r = go([L('old'), L('flag', { flag: true, sched: '2026-12-26' }), L('due', { due: '2026-12-30', sched: '2026-12-26' })], [[T, { from: 540, to: 600 }]], { fixed: [{ day: T, at: 660, min: 60 }] })
    expect(r.moves).toEqual([{ key: 'due', day: T, at: 600 }, { key: 'flag', day: T, at: 720 }, { key: 'old', day: T, at: 780 }])
  })
  it('하루 몫이 차면 다음 날로 — 주말은 건너뛴다', () => { const r = go(['a', 'b', 'c'].map((k) => L(k, { min: 120 })), [], { today: '2026-12-31' }); expect(r.moves.map((m) => m.day)).toEqual(['2026-12-31', '2026-12-31', '2027-01-01']); expect(go(['a', 'b', 'c', 'd', 'e'].map((k) => L(k, { min: 120 })), [], { today: '2026-12-31' }).moves.at(-1)!.day).toBe('2027-01-04') })
  it('가서 하는 일정은 앞뒤로 이동 시간을 비운다 · «한가함» 은 막지 않는다', () => { expect(go([L('a')], [[T, { from: 600, to: 660, site: true }]]).moves[0].at).toBe(720); expect(go([L('a')], [[T, { from: 600, to: 660 }]]).moves[0].at).toBe(540); expect(go([L('a')], [[T, { from: 540, to: 660, site: true, free: true }]]).moves[0].at).toBe(540) })
  it('바쁨으로 둔 종일 일정과 쉬는 날에는 안 넣는다', () => { expect(go([L('a')], [[T, { allDay: true }]]).moves[0].day).toBe('2026-12-29'); expect(go([L('a')], [[T, { allDay: true, free: true }]]).moves[0].day).toBe(T); expect(go([L('a')], [], { rule: { away: [{ from: T, to: '2027-01-07' }] } }).moves[0].day).toBe('2027-01-08') })
  it('마감이 있으면 그 안에 — 쉬는 날뿐이면 쉬는 날에라도, 하루 몫이 찼어도', () => {
    expect(go([L('a', { due: '2026-12-27' })], [], { today: '2026-12-26' }).moves[0].day).toBe('2026-12-26')
    expect(go([L('a', { due: T })], [], { fixed: [{ day: T, min: 240 }] }).moves[0].day).toBe(T); expect(go([L('a')], [], { fixed: [{ day: T, min: 240 }] }).moves[0].day).toBe('2026-12-29')
    expect(go([L('a', { due: '2026-12-01' })]).moves[0].day).toBe(T)
  })
  it('시각이 없던 일에는 날만 · 늦은 오후에는 내일로 · 오늘은 지금 뒤로만', () => { expect(go([L('a', { timed: false })]).moves[0]).toEqual({ key: 'a', day: T }); expect(go([L('a', { timed: false })], [], { now: 1100 }).moves[0].day).toBe('2026-12-29'); expect(go([L('a')], [], { now: 710 }).moves[0].at).toBe(720); expect(go([L('a')], [], { now: 720 }).moves[0].at).toBe(735) })
  it('세 번 옮겼는데 또 밀렸으면 옮기지 않고 묻는다 · 자리가 없으면 그대로 둔다', () => { expect(go([L('a', { n: 3 }), L('b', { n: 2 })])).toMatchObject({ ask: ['a'], moves: [{ key: 'b' }] }); expect(go([L('a')], [], { rule: { away: [{ from: T, to: '2027-02-01' }] } })).toEqual({ moves: [], ask: [], full: ['a'] }) })
  it('규칙 파일 — 처음 적어 주는 글은 기본값과 같다 · 틀린 줄은 넘어간다', () => {
    expect(readPlanRule(PLAN_HEAD)).toEqual(PLAN_RULE); expect(readPlanRule('- 일하는 시간: 25시\n- 이동 시간: 많이\n그냥 글')).toEqual(PLAN_RULE)
    expect(readPlanRule('- 일하는 시간: 10–18:30\n- 쉬는 요일: 일\n- 쉬는 날: 2027-03-09 – 2027-03-12 여행\n- 쉬는 날: 2027-02-01\n- 이동 시간: 90분\n- 하루 몫: 3시간')).toMatchObject({ from: 600, to: 1110, off: [0], away: [{ from: '2027-03-09', to: '2027-03-12' }, { from: '2027-02-01', to: '2027-02-01' }], ride: 90, cap: 180 })
  })
})
