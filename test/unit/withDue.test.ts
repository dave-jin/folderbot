import { describe, it, expect } from 'vitest'
import { withDue } from '../../src/core/botName'

/**
 * DZ · 마감 칩에서 날짜 바꾸기 (2026-12-02 Dave «A안 · 목록 칩 바로»).
 * 폴더 이름의 **날짜 머리만** 갈아 끼운다 — 타입·이름은 한 글자도 안 건드린다.
 */
describe('withDue — 날짜 머리만 바꾼다', () => {
  it('날 → 날', () => expect(withDue('2026-11-23_강의-카카오페이-LLM위키', '2026-12-10')).toBe('2026-12-10_강의-카카오페이-LLM위키'))
  it('날 → 달까지 · 해까지', () => {
    expect(withDue('2026-11-23_강의-카카오페이-LLM위키', '2027-03')).toBe('2027-03_강의-카카오페이-LLM위키')
    expect(withDue('2026-11-23_강의-카카오페이-LLM위키', '2027')).toBe('2027_강의-카카오페이-LLM위키')
  })
  it('달·해 → 날', () => {
    expect(withDue('2027-03_책쓰기-천재ADHD', '2027-03-15')).toBe('2027-03-15_책쓰기-천재ADHD')
    expect(withDue('2026_멘토링-디캠프', '2026-12-31')).toBe('2026-12-31_멘토링-디캠프')
  })
  it('이름 안의 다른 `_` 는 그대로', () => expect(withDue('2026-11-23_a_b', '2026-12-01')).toBe('2026-12-01_a_b'))
  it('NFD 로 들어와도 NFC 로 낸다', () => expect(withDue('2026-11-23_강의-가'.normalize('NFD'), '2026-12-01')).toBe('2026-12-01_강의-가'))
  it('날짜 머리가 없는 폴더는 null — 상시 폴더(Area)는 마감이 없다', () => {
    expect(withDue('제품_FolderBot', '2026-12-01')).toBeNull()
    expect(withDue('2026-13-01_x', '2026-12-01')).toBeNull()   // 규칙 밖 날짜도 날짜 머리로 안 본다
    expect(withDue('2026-11-23', '2026-12-01')).toBeNull()      // `_` 뒤 이름이 없다
  })
  it('새 날짜가 틀리면 null', () => {
    for (const bad of ['', '2026-02-30', '2026-13', '26-12-01', '2026-12-1', '2026-12-01_x', '2026/12/01']) expect(withDue('2026-11-23_x', bad)).toBeNull()
  })
})
