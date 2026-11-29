import { describe, it, expect } from 'vitest'
import { unreadOrder } from '../../src/core/sessionTabs'

// DX · «확인 기다림» 띠 — 끝났는데 안 읽은 채팅 세션만, 최근 답부터
const s = (id: string, o: Record<string, unknown> = {}) => ({ id, botId: 'b', state: 'done', lastActivity: 1, lastReplyAt: 100, readAt: 0, ...o }) as never
describe('unreadOrder', () => {
  it('안 읽은 끝난 채팅만 — 읽은 것 · 일하는 중 · 내 답 기다림 · 답 없는 새 세션은 뺀다', () => {
    const l = [s('a'), s('read', { readAt: 200 }), s('run', { state: 'running' }), s('wait', { state: 'awaiting_input' }), s('new', { lastReplyAt: undefined }), s('bg', { bg: 1 })]
    expect(unreadOrder(l).map((x: { id: string }) => x.id)).toEqual(['a'])
  })
  it('자동화 세션(루틴 · 소통 · 채널 · 봇끼리)은 뺀다 — 이어받은 것은 채팅이라 남긴다', () => {
    const l = [s('r', { routine: 'x' }), s('c', { comm: true }), s('ch', { channel: 'p' }), s('d', { delegated: true }), s('ad', { routine: 'x', adopted: true })]
    expect(unreadOrder(l).map((x: { id: string }) => x.id)).toEqual(['ad'])
  })
  it('최근에 답이 온 것부터 · 같으면 id 순 · 모르는 봇은 뺀다', () => {
    const l = [s('b1', { lastReplyAt: 10 }), s('b3', { lastReplyAt: 30 }), s('b2', { lastReplyAt: 30 }), s('x', { botId: 'gone', lastReplyAt: 99 })]
    expect(unreadOrder(l, (id) => id === 'b').map((x: { id: string }) => x.id)).toEqual(['b2', 'b3', 'b1'])
  })
})
