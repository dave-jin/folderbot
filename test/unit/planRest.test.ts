import { describe, it, expect } from 'vitest'
import { asksTodo, lastHumanText, setMetaLine, splitMeta, staleProposal } from '../../src/core/todo'
import { bareDayAsk } from '../../src/core/due'
import { botDueChip } from '../../src/core/botName'
import type { ChatItem } from '../../src/core/types'

/** 10/16 기획안의 남은 것 — 제안 날짜·접기 · 정식 줄 예외 · 맨 숫자 묻기 · 레일 칩 */
const T = new Date(2026, 9, 16, 10)

describe('CK-3 · 제안 날짜와 7일 접기', () => {
  it('제안 표식에 날짜를 읽고 쓴다 · 정식이 되면 날짜도 지운다', () => {
    expect(splitMeta('x <!-- bot:proposed 2026-10-09 -->').meta).toEqual({ by: 'bot', proposed: true, proposedAt: '2026-10-09' })
    expect(setMetaLine('- [ ] 제안 <!-- bot:proposed 2026-10-09 -->', 0, { proposed: false })).toBe('- [ ] 제안 <!-- bot -->')
    expect(setMetaLine('- [ ] 제안 <!-- bot:proposed 2026-10-09 -->', 0, { due: '2026-10-20' })).toBe('- [ ] 제안 📅 2026-10-20 <!-- bot:proposed 2026-10-09 -->')
  })
  it('7일 지난 제안만 접는다 · 날짜 없는 옛 제안은 안 접는다', () => {
    expect(staleProposal({ proposed: true, proposedAt: '2026-10-09' }, T)).toBe(true)
    expect(staleProposal({ proposed: true, proposedAt: '2026-10-10' }, T)).toBe(false)
    expect(staleProposal({ proposed: true }, T)).toBe(false)
    expect(staleProposal({ proposedAt: '2026-01-01' }, T)).toBe(false)
  })
})

describe('CK-3 · 규칙 2의 예외 — 사람이 «할 일로 적어 줘» 한 턴만 정식', () => {
  it.each([['이거 할 일로 적어 줘', true], ['todo 에 추가해', true], ['할일 정리해 줘', true], ['체크리스트에 넣어 둬', true], ['todo.md 에 넣어 줘', true], ['todo.md에 추가해', true],
    ['배포해 줘', false], ['할 일 마감 기능을 개발해 줘', false], ['태스크 매니저 비교해 봐', false]])('%s → %s', (t, want) => { expect(asksTodo(t)).toBe(want) })
  it('마지막 사람 말', () => {
    const items = [{ id: 'u', t: 1, kind: 'user', text: '앞' }, { id: 'a', t: 2, kind: 'assistant', text: '답' }, { id: 'u2', t: 3, kind: 'user', text: '뒤' }, { id: 's', t: 4, kind: 'system', text: 's' }] as ChatItem[]
    expect(lastHumanText(items)).toBe('뒤'); expect(lastHumanText([])).toBe('')
  })
})

describe('CK-1 · 맨 숫자 · 레일 칩', () => {
  it('끝이 맨 숫자면 묻는다 · 날짜 말이면 안 묻는다', () => {
    expect(bareDayAsk('회의실 예약 20')).toBe(20)
    expect(bareDayAsk('강의안 20일')).toBeNull()
    expect(bareDayAsk('강의안 10/20')).toBeNull()
    expect(bareDayAsk('20')).toBeNull()
    expect(bareDayAsk('예약 45')).toBeNull()
  })
  it('레일 칩 — 줄 마감이 폴더 마감보다 이르면 그 날', () => {
    expect(botDueChip({ due: { date: '2026-10-31', precision: 'day' }, todoDue: '2026-10-18' }, T)).toMatchObject({ text: '10/18 D-2', line: true })
    expect(botDueChip({ due: { date: '2026-10-17', precision: 'day' }, todoDue: '2026-10-18' }, T)).toMatchObject({ text: '10/17 D-1', line: false })
    expect(botDueChip({ todoDue: '2026-10-15' }, T)).toMatchObject({ tone: 'past', line: true })
    expect(botDueChip({}, T)).toBeNull()
  })
})
