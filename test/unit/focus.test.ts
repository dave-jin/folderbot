import { describe, it, expect } from 'vitest'
import { FOCUS_MS, REST_MS, advance, cleanFocus, clock, focusFileName, leftMs, pickFocus, skipRest, spentOf, startFocus, stopFocus } from '../../src/core/focus'

const T0 = 1_700_000_000_000
const min = (n: number) => n * 60_000

describe('집중 타이머 (FT)', () => {
  it('시작하면 25분 집중이고 남은 시간이 준다', () => {
    const t = startFocus(T0, 'b1', 4, '강의 슬라이드')
    expect(t.phase).toBe('focus')
    expect(leftMs(t, T0)).toBe(FOCUS_MS)
    expect(leftMs(t, T0 + min(10))).toBe(min(15))
    expect(advance(t, T0 + min(24))).toBe(t)
  })

  it('25분이 지나면 고르기로 가고 25분을 든다', () => {
    const t = advance(startFocus(T0, 'b1', 4, 'x'), T0 + FOCUS_MS)!
    expect(t.phase).toBe('pick')
    expect(t.spentMin).toBe(25)
    expect(leftMs(t, T0 + FOCUS_MS + 999)).toBe(0)
  })

  it('멈추기는 일시정지가 아니라 그때까지 한 분을 들고 고르기로 간다 (최소 1분)', () => {
    const t = startFocus(T0, 'b1', 4, 'x')
    expect(stopFocus(t, T0 + min(12) + 20_000).spentMin).toBe(12)
    expect(stopFocus(t, T0 + 5_000).spentMin).toBe(1)
    expect(stopFocus(t, T0 + min(12)).phase).toBe('pick')
    expect(spentOf(t, T0 + min(40))).toBe(25)
  })

  it('끝남 — 완료 표시 + 5분 쉬기 → 쉬기가 끝나면 타이머가 사라진다', () => {
    const p = advance(startFocus(T0, 'b1', 4, 'x'), T0 + FOCUS_MS)!
    const r = pickFocus(p, 'done', T0 + min(26))!
    expect(r.completeTodo).toBe(true)
    expect(r.record).toEqual({ from: T0, to: T0 + min(26), min: 25, title: 'x', line: 4, pick: 'done' })
    expect(r.next!.phase).toBe('rest')
    expect(leftMs(r.next!, T0 + min(26))).toBe(REST_MS)
    expect(advance(r.next!, T0 + min(31))).toBeNull()
  })

  it('한 번 더 — 5분 쉬고 같은 일로 새 25분 (오래 꺼져 있었으면 지금부터 센다)', () => {
    const p = advance(startFocus(T0, 'b1', 4, 'x'), T0 + FOCUS_MS)!
    const r = pickFocus(p, 'again', T0 + min(25))!
    expect(r.completeTodo).toBe(false)
    const late = T0 + min(90)
    const n = advance(r.next!, late)!
    expect(n.phase).toBe('focus')
    expect(n.line).toBe(4)
    expect(n.startedAt).toBe(late)
    expect(leftMs(n, late)).toBe(FOCUS_MS)
  })

  it('여기까지 — 기록만 남기고 쉬기 없이 끝', () => {
    const p = stopFocus(startFocus(T0, 'b1', 4, 'x'), T0 + min(7))
    const r = pickFocus(p, 'stop', T0 + min(8))!
    expect(r.next).toBeNull()
    expect(r.completeTodo).toBe(false)
    expect(r.record.min).toBe(7)
  })

  it('그만 쉬기 — 끝남이면 끝, 한 번 더면 바로 다음 집중', () => {
    const p = advance(startFocus(T0, 'b1', 4, 'x'), T0 + FOCUS_MS)!
    expect(skipRest(pickFocus(p, 'done', T0 + min(25))!.next!, T0 + min(26))).toBeNull()
    expect(skipRest(pickFocus(p, 'again', T0 + min(25))!.next!, T0 + min(26))!.phase).toBe('focus')
  })

  it('단계가 맞지 않는 요청은 무시한다', () => {
    const f = startFocus(T0, 'b1', 4, 'x')
    expect(pickFocus(f, 'done', T0)).toBeNull()
    expect(skipRest(f, T0)).toBe(f)
    const p = stopFocus(f, T0 + min(3))
    expect(stopFocus(p, T0 + min(4))).toBe(p)
  })

  it('저장된 값 거르기 — 깨진 것은 버린다', () => {
    const t = startFocus(T0, 'b1', 4, 'x')
    expect(cleanFocus(JSON.parse(JSON.stringify(t)))).toEqual(t)
    expect(cleanFocus(null)).toBeNull()
    expect(cleanFocus({ ...t, phase: 'pause' })).toBeNull()
    expect(cleanFocus({ ...t, endsAt: 'x' })).toBeNull()
    expect(cleanFocus({ ...t, botId: '' })).toBeNull()
  })

  it('시계와 기록 파일 이름', () => {
    expect(clock(FOCUS_MS)).toBe('25:00')
    expect(clock(61_000)).toBe('1:01')
    expect(clock(500)).toBe('0:01')
    expect(clock(-5)).toBe('0:00')
    expect(focusFileName('mac-mini.local')).toBe('mac-mini.jsonl')
    expect(focusFileName('Daveui MacBook/Pro')).toBe('Daveui-MacBook-Pro.jsonl')
    expect(focusFileName('')).toBe('host.jsonl')
  })
})
