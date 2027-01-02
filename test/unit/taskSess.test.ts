import { describe, expect, it } from 'vitest'
import { sessArea } from '../../src/core/autoArea'
import { live, nowLine, sessGroups, stateOf, taskSessions } from '../../src/core/taskSess'
import type { SessionInfo } from '../../src/core/types'

const NOW = 1_800_000_000_000, H = 3600_000
const s = (id: string, x: Partial<SessionInfo> = {}): SessionInfo => ({ id, botId: 'b1', name: id, state: 'idle', cliSessionId: 'c', createdAt: NOW - H, lastActivity: NOW - H, alive: false, hibernated: false, pending: [], ...x }) as SessionInfo
const ask = { requestId: 'r', toolName: 'AskUserQuestion', displayName: '질문', description: '', input: { questions: [{ question: '어느 안으로\n갈까요?' }] }, suggestions: [], ask: true }

describe('PO · 할 일에 이어진 세션의 상태', () => {
  it('다섯 가지로 가른다', () => {
    expect(stateOf(s('a', { state: 'awaiting_input' }))).toBe('wait'); expect(stateOf(s('a', { state: 'running', pending: [ask] }))).toBe('wait')
    expect(stateOf(s('a', { state: 'running' }))).toBe('run'); expect(stateOf(s('a', { bg: 1, lastReplyAt: 5 }))).toBe('run')
    expect(stateOf(s('a', { state: 'error' }))).toBe('err'); expect(stateOf(s('a', { stopped: { at: 1 } }))).toBe('err')
    expect(stateOf(s('a', { lastReplyAt: 5, readAt: 4 }))).toBe('done'); expect(stateOf(s('a', { lastReplyAt: 5, readAt: 5 }))).toBe('idle')
  })
  it('GD · 넘겼지만 안 보낸 세션은 보내기 전이다 — 도는 것으로 치지 않는다', () => {
    expect(stateOf(s('a', { unsent: 'fill' }))).toBe('draft'); expect(stateOf(s('a', { unsent: 'ready' }))).toBe('draft'); expect(live(s('a', { unsent: 'ready' }))).toBe(false); expect(stateOf(s('a', { unsent: 'ready', state: 'running' }))).toBe('run')
    expect(nowLine(s('a', { unsent: 'fill' }))).toBe('시킬 말을 쓰는 중'); expect(nowLine(s('a', { unsent: 'ready' }))).toBe('읽고 보내면 시작해요')
    const g = sessGroups([s('d', { unsent: 'ready', task: 't1' })], 'orch', NOW); expect(g.draft.map((v) => v.id)).toEqual(['d']); expect(g.rest).toEqual([])
  })
  it('지금 하는 일 한 줄', () => {
    expect(nowLine(s('a', { state: 'awaiting_input', pending: [ask] }))).toBe('어느 안으로 갈까요?'); expect(nowLine(s('a', { state: 'running', activity: 'Read · 초안.md' }))).toBe('Read · 초안.md')
    expect(nowLine(s('a', { state: 'error', lastError: '긴 줄\n한도를 다 썼어요' }))).toBe('한도를 다 썼어요'); expect(nowLine(s('a'))).toBe('')
  })
  it('세션이 여럿이면 급한 것이 앞이고, 도는 것만 살아 있다고 친다', () => {
    const m = taskSessions([s('old', { task: 't1', lastReplyAt: 5 }), s('w', { task: 't1', state: 'awaiting_input' }), s('r', { task: 't1', state: 'running' }), s('x')])
    expect(m.get('t1')!.map((v) => v.id)).toEqual(['w', 'r', 'old']); expect(m.size).toBe(1); expect(m.get('t1')!.filter((v) => live(v))).toHaveLength(2)
  })
  it('할 일을 맡은 세션은 오케스트레이터가 열었어도 자동 정리에 안 걸린다', () => { expect(sessArea({ delegated: true })).toBe('auto'); expect(sessArea({ delegated: true, task: 't1' })).toBe('chat') })
})
describe('PO · 세션 보기의 묶음', () => {
  it('🔴 OT · 프로젝트 없는 대화는 관리자 대화와 같은 봇이어도 목록에 선다', () => {
    const g = sessGroups([s('mine', { botId: 'orch' }), s('free', { botId: 'orch', loose: true }), s('freerun', { botId: 'orch', loose: true, state: 'running' })], 'orch', NOW)
    expect(g.rest.map((v) => v.id)).toEqual(['free']); expect(g.run.map((v) => v.id)).toEqual(['freerun'])
  })
  it('루틴은 접히되 답을 기다리면 맨 위에 선다. 오케스트레이터와 나눈 대화는 옆 칸에 있어 빠진다', () => {
    const g = sessGroups([s('rw', { routine: 'r', state: 'awaiting_input' }), s('rr', { routine: 'r', state: 'running' }), s('c', { comm: true }), s('run', { state: 'running' }), s('chk', { lastReplyAt: 9 }), s('bad', { state: 'error' }), s('rest'), s('old', { lastActivity: NOW - 8 * 24 * H }), s('oldbad', { state: 'error', lastActivity: NOW - 8 * 24 * H }), s('orch', { botId: 'orch' }), s('orchw', { botId: 'orch', state: 'awaiting_input' }), s('orcht', { botId: 'orch', task: 't1' })], 'orch', NOW)
    const ids = (l: SessionInfo[]) => l.map((v) => v.id).sort()
    expect(ids(g.wait)).toEqual(['orchw', 'rw']); expect(ids(g.run)).toEqual(['run']); expect(ids(g.check)).toEqual(['bad', 'chk']); expect(ids(g.rest)).toEqual(['orcht', 'rest']); expect(ids(g.old)).toEqual(['old', 'oldbad']); expect(ids(g.auto)).toEqual(['c', 'rr'])
  })
})
