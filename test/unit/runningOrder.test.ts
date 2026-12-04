import { describe, it, expect } from 'vitest'
import { runningOrder } from '../../src/core/sessionTabs'

// RB · «진행 중» 띠 — 일하는 중(뒤에서 일하는 중 포함) 채팅 세션만, 이번 턴을 최근에 시작한 것부터
const s = (id: string, o: Record<string, unknown> = {}) => ({ id, botId: 'b', state: 'running', lastActivity: 1, turnStartedAt: 100, ...o }) as never
const ids = (l: { id: string }[]) => l.map((x) => x.id)
describe('runningOrder', () => {
  it('일하는 중 · 뒤에서 일하는 중만 — 내 답 기다림 · 끝남 · 안 읽음은 뺀다', () => {
    const l = [s('a'), s('bg', { state: 'done', bg: 2 }), s('wait', { state: 'awaiting_input' }), s('done', { state: 'done' }), s('unread', { state: 'done', lastReplyAt: 5, readAt: 0 })]
    expect(ids(runningOrder(l))).toEqual(['a', 'bg'])
  })
  it('자동화 세션(루틴 · 소통 · 채널 · 봇끼리)은 뺀다 — 이어받은 것은 채팅이라 남긴다', () => {
    const l = [s('r', { routine: 'x' }), s('c', { comm: true }), s('ch', { channel: 'p' }), s('d', { delegated: true }), s('ad', { routine: 'x', adopted: true })]
    expect(ids(runningOrder(l))).toEqual(['ad'])
  })
  it('최근에 시작한 턴부터 · 턴 시각이 없으면 마지막 움직임 · 같으면 id 순 · 모르는 봇은 뺀다', () => {
    const l = [s('b1', { turnStartedAt: 10 }), s('b3', { turnStartedAt: 30 }), s('b2', { turnStartedAt: 30 }), s('nt', { turnStartedAt: undefined, lastActivity: 20 }), s('x', { botId: 'gone', turnStartedAt: 99 })]
    expect(ids(runningOrder(l, (id) => id === 'b'))).toEqual(['b2', 'b3', 'nt', 'b1'])
  })
})
