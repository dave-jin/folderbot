import { describe, it, expect } from 'vitest'
import { MAX_MIN, advance, chooseFocus, cleanFocus, clock, endFocus, focusFileName, lastMemo, leftMs, overMs, pauseFocus, resumeFocus, skipRest, spentOf, startFocus, type FocusTimer } from '../../src/core/focus'
import { CFG_DEFAULT, readFocusCfg } from '../../src/core/focusCfg'

const T0 = 1_700_000_000_000
const min = (n: number) => n * 60_000
const C = CFG_DEFAULT
const go = (len = 25, x = {}): FocusTimer => startFocus(T0, { botId: 'b1', line: 4, title: '강의 슬라이드', len, ...x })

describe('포커스 모드의 셈 (FM)', () => {
  it('정한 길이만큼 세고 남은 시간이 준다', () => {
    const t = go(45); expect(leftMs(t, T0 + min(10))).toBe(min(35)); expect(advance(t, T0 + min(44), C, 0)).toBeNull()
  })
  it('🔴 끝나는 순간 기록이 나오고 저절로 쉰다', () => {
    const r = advance(go(), T0 + min(25), C, 0)!
    expect(r.why).toBe('end'); expect(r.ended).toMatchObject({ from: T0, to: T0 + min(25), min: 25, title: '강의 슬라이드', line: 4 }); expect(r.counts).toBe(true)
    expect(r.t).toMatchObject({ phase: 'rest', restMin: 5 }); expect(leftMs(r.t!, T0 + min(25))).toBe(min(5))
    expect(advance(r.t!, T0 + min(30), C, 1)).toEqual({ t: null, why: 'rest-end' })
  })
  it('🔴 잠들었다 늦게 깨어나도 정한 때에 끝난 것으로 남는다 — 쉬기도 지났으면 바로 끝', () => {
    const r = advance(go(), T0 + min(300), C, 0)!
    expect(r.ended).toMatchObject({ min: 25, to: T0 + min(25) }); expect(r.t).toBeNull()
    expect(leftMs(advance(go(), T0 + min(27), C, 0)!.t!, T0 + min(27))).toBe(min(3))
  })
  it('🔴 FA · 문서에 적은 할 일은 어느 문서인지를 끝까지 들고 간다 — 기록 · 쉬고 다시 · 이어서 · 저장', () => {
    const rel = '02_작업/회의록.md', t = go(25, { rel }), r = advance(t, T0 + min(25), C, 0)!
    expect(t.rel).toBe(rel); expect(r.ended!.rel).toBe(rel); expect(r.t!.rel).toBe(rel)
    expect(advance({ ...r.t!, again: true }, T0 + min(30), C, 1)!.t).toMatchObject({ phase: 'focus', rel, line: 4 }); expect(chooseFocus(null, r.ended!, 'again', T0 + min(40), C, 1)).toMatchObject({ rel, line: 4 })
    expect(cleanFocus(JSON.parse(JSON.stringify(t)))).toEqual(t); expect('rel' in go()).toBe(false)
  })
  it('🔴 멈춘 시간은 집중에서 빠진다', () => {
    const p = pauseFocus(go(), T0 + min(10)); expect(leftMs(p, T0 + min(50))).toBe(min(15)); expect(advance(p, T0 + min(50), C, 0)).toBeNull()
    const t = resumeFocus(p, T0 + min(50)); expect(leftMs(t, T0 + min(50))).toBe(min(15)); expect(spentOf(t, T0 + min(55))).toBe(15)
    expect(advance(t, T0 + min(65), C, 0)!.ended!.min).toBe(25)
    expect(endFocus(pauseFocus(go(), T0 + min(7)), T0 + min(90), C, 0)!.ended).toMatchObject({ min: 7, to: T0 + min(7) })
  })
  it('마치기 — 그때까지 한 분을 기록하고 쉰다. 다 안 채웠으면 긴 휴식 횟수에 안 든다', () => {
    const r = endFocus(go(), T0 + min(12), C, 3)!; expect(r.ended!.min).toBe(12); expect(r.counts).toBe(false); expect(r.t).toMatchObject({ phase: 'rest', restMin: 5 })
    expect(endFocus(go(), T0 + 5_000, C, 0)!.ended!.min).toBe(1)
  })
  it('네 번째 뒤에는 길게 쉬고, «5분 더» 는 횟수에 들지 않는다', () => {
    expect(advance(go(), T0 + min(25), C, 3)!.t).toMatchObject({ restMin: 15, long: true })
    const x = advance(go(5, { extra: true }), T0 + min(5), C, 3)!; expect(x.counts).toBe(false); expect(x.t).toMatchObject({ restMin: 5 })
  })
  it('계속 세기 — 종만 치고 이어 세며 세 시간에서 멈춘다', () => {
    const c = { ...C, end: 'count' as const }, r = advance(go(), T0 + min(25), c, 0)!
    expect(r.why).toBe('ring'); expect(r.ended).toBeUndefined(); expect(overMs(r.t!, T0 + min(31))).toBe(min(6)); expect(leftMs(r.t!, T0 + min(31))).toBe(0)
    expect(endFocus(r.t!, T0 + min(40), c, 0)!.ended!.min).toBe(40)
    expect(advance(r.t!, T0 + min(500), c, 0)!.ended!.min).toBe(MAX_MIN)
  })
  it('물어보기 — 고를 때까지 쉬지 않고 기다린다', () => {
    const c = { ...C, end: 'ask' as const }, r = advance(go(), T0 + min(25), c, 0)!; expect(r.t).toMatchObject({ phase: 'pick', spentMin: 25 }); expect(r.ended!.min).toBe(25)
    const t = chooseFocus(r.t, r.ended!, 'done', T0 + min(40), c, 1)!; expect(t.phase).toBe('rest'); expect(leftMs(t, T0 + min(40))).toBe(min(5))
  })
  it('고르기 — 끝냈어요는 마저 쉬고, 이어서는 쉬고 다시, 여기까지는 바로 끝. 쉬기가 끝난 뒤에도 고를 수 있다', () => {
    const r = advance(go(), T0 + min(25), C, 0)!, L = r.ended!, now = T0 + min(26)
    expect(chooseFocus(r.t, L, 'done', now, C, 1)!.again).toBe(false); expect(chooseFocus(r.t, L, 'stop', now, C, 1)).toBeNull()
    const again = chooseFocus(r.t, L, 'again', now, C, 1)!; expect(advance(again, T0 + min(90), C, 1)!.t).toMatchObject({ phase: 'focus', startedAt: T0 + min(90), len: 25 })
    expect(chooseFocus(null, L, 'again', now, C, 1)).toMatchObject({ phase: 'focus', startedAt: now }); expect(chooseFocus(null, L, 'done', now, C, 1)).toBeNull()
  })
  it('저절로 다시 집중 — 긴 휴식 뒤와 «끝냈어요» 뒤에는 멈춘다', () => {
    const c = { ...C, auto: true }, r = advance(go(), T0 + min(25), c, 0)!; expect(advance(r.t!, T0 + min(30), c, 1)!.t!.phase).toBe('focus')
    expect(advance(advance(go(), T0 + min(25), c, 3)!.t!, T0 + min(40), c, 4)!.t).toBeNull()
    expect(advance(chooseFocus(r.t, r.ended!, 'done', T0 + min(26), c, 1)!, T0 + min(30), c, 1)!.t).toBeNull()
    expect(skipRest(r.t!, T0 + min(26), C)!.t).toBeNull(); expect(skipRest(go(), T0, C)).toBeNull()
  })
  it('저장된 값 — 1판의 값은 채워 읽고 깨진 것은 버린다', () => {
    const t = go(); expect(cleanFocus(JSON.parse(JSON.stringify(t)))).toEqual(t)
    expect(cleanFocus({ botId: 'b1', line: 3, title: 'x', phase: 'rest', startedAt: T0, endsAt: T0 + min(30), spentMin: 25, again: true })).toMatchObject({ len: 25, restMin: 5, paused: 0, again: true })
    for (const bad of [null, { ...t, phase: 'pause' }, { ...t, endsAt: 'x' }, { ...t, botId: '' }]) expect(cleanFocus(bad)).toBeNull()
  })
  it('시계 · 파일 이름 · 설정 · 지난 «어디까지»', () => {
    expect([min(25), 61_000, 500, -5].map(clock)).toEqual(['25:00', '1:01', '0:01', '0:00'])
    expect(['mac-mini.local', 'Daveui MacBook/Pro', ''].map(focusFileName)).toEqual(['mac-mini.jsonl', 'Daveui-MacBook-Pro.jsonl', 'host.jsonl'])
    expect(readFocusCfg({ len: 500, ask: 'loud', tick: 'rain', hold: false, x: 1 })).toEqual({ ...C, len: 120, tick: 'rain', hold: false })
    const log = ['{"from":1,"title":"가"}', '{"ref":1,"memo":"둘째 장까지"}', '{"from":2,"title":"나"}', '{"ref":2,"memo":"다른 일"}', '{깨진'].join('\n')
    expect(lastMemo(log, '가')).toEqual({ at: 1, memo: '둘째 장까지' }); expect(lastMemo(log, '다')).toBeNull()
  })
})
