import { describe, expect, it } from 'vitest'
import { monthOf, monthStep } from '../../src/core/tasks'
import { parseTodo } from '../../src/core/todo'

describe('한 달 보기의 날들', () => {
  it('일요일부터 토요일까지 꽉 찬 주로', () => {
    const d = monthOf('2026-12-26'); expect([d[0], d.at(-1), d.length]).toEqual(['2026-11-29', '2027-01-02', 35])
    expect(monthOf('2026-02-10')).toHaveLength(28); expect(monthOf('2027-01-15')).toHaveLength(42)
  })
  it('달 넘기기 — 31일에서 넘겨도 한 달을 건너뛰지 않는다', () => { expect(monthStep('2027-01-31', 1).slice(0, 7)).toBe('2027-02'); expect(monthStep('2027-01-31', -1).slice(0, 7)).toBe('2026-12') })
})
describe('제목 속 시각', () => {
  it('숫자 사이의 쌍점은 제목과 설명을 가르지 않는다', () => {
    const [a, b, c] = parseTodo('- [ ] 영상 17:26~31:18 보기\n- [ ] 1:1 노트: 약 30분\n- [ ] 9/24 입금자 확인: 3명\n')
    expect([a.title, a.desc]).toEqual(['영상 17:26~31:18 보기', '']); expect([b.title, b.desc]).toEqual(['1:1 노트', '약 30분']); expect([c.title, c.desc]).toEqual(['9/24 입금자 확인', '3명'])
  })
})
