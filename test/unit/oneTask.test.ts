import { describe, expect, it } from 'vitest'
import { closeHash, hasOpen, openHash, placeOf, todayView } from '../../src/core/place'
import { FOLD_MS, findWork, groupWorks, liftedIds, worksOf } from '../../src/core/oneTask'
import type { SessionInfo } from '../../src/core/types'

const NOW = 1_800_000_000_000
const S = (id: string, o: Partial<SessionInfo> = {}): SessionInfo => ({ id, botId: 'p1', name: id, state: 'idle', cliSessionId: null, createdAt: NOW - 1000, lastActivity: NOW - 1000, alive: false, hibernated: false, pending: [], bg: 0, ...o }) as SessionInfo

describe('메뉴 넷의 자리', () => {
  it('주소에서 자리를 읽는다', () => {
    expect(placeOf({})).toBe('today')
    expect(placeOf({ today: '1' })).toBe('today')
    expect(placeOf({ todo: 'week' })).toBe('today')
    expect(placeOf({ todo: 'all' })).toBe('all')
    expect(placeOf({ todo: 'sess' })).toBe('all')
    expect(placeOf({ bot: 'p1' })).toBe('proj')
    expect(placeOf({ bot: 'orch' })).toBe('admin')
    expect(placeOf({ peer: 'x', today: '1' })).toBe('peer')
  })
  it('프로젝트 없는 대화는 관리자가 아니라 오늘이다', () => {
    expect(placeOf({ bot: 'orch', s: 'a' }, { botId: 'orch', loose: true })).toBe('today')
    expect(placeOf({ bot: 'orch', s: 'a' }, { botId: 'orch' })).toBe('admin')
  })
  it('목록에서 연 대화는 자리를 지키고, 닫으면 그 목록으로 돌아간다', () => {
    const o = openHash({ todo: 'week' }, 'today', { bot: 'p1', s: 'a' })
    expect(o).toEqual({ bot: 'p1', s: 'a', today: '1', todo: 'week' })
    expect(placeOf(o, { botId: 'p1' })).toBe('today'); expect(todayView(o)).toBe('week'); expect(hasOpen(o)).toBe(true)
    const c = closeHash(o, 'today'); expect(c).toEqual({ bot: 'p1', today: '1', todo: 'week' }); expect(hasOpen(c)).toBe(false)
    // 폰의 하루 시간표에서 연 일은 닫으면 시간표로 — 처음에는 오늘 목록으로 떨어졌다(test/today.mjs 가 잡았다)
    const tm = openHash({ todo: 'today', tm: '1' }, 'today', { bot: 'p1', tk: 't1' }); expect(tm).toEqual({ bot: 'p1', tk: 't1', today: '1', tm: '1' }); expect(closeHash(tm, 'today')).toEqual({ bot: 'p1', today: '1', tm: '1' })
    const a = openHash({ todo: 'some' }, 'all', { bot: 'p1', tk: 't1' }); expect(a).toEqual({ bot: 'p1', tk: 't1', todo: 'some' }); expect(placeOf(a)).toBe('all')
    expect(openHash({}, 'proj', { bot: 'p1', s: 'a' })).toEqual({ bot: 'p1', s: 'a' })
  })
})

describe('할 일 하나에 대화 하나', () => {
  const T = (id: string, o = {}) => ({ botId: 'p1', id, title: `일 ${id}`, ...o })
  it('한 할 일의 대화가 여럿이면 지금 것 하나만, 나머지는 지난 대화', () => {
    const ws = worksOf([T('a')], [S('s1', { task: 'a', lastActivity: NOW - 9000 }), S('s2', { task: 'a', lastActivity: NOW - 10 })])
    expect(ws).toHaveLength(1); expect(ws[0].cur?.id).toBe('s2'); expect(ws[0].past.map((x) => x.id)).toEqual(['s1'])
    expect(findWork(ws, 's1')).toBe(ws[0]); expect(findWork(ws, undefined, 'a')).toBe(ws[0])
  })
  it('할 일로 안 남긴 대화는 번호가 있어도 한 줄로 서고, 같은 번호끼리 묶인다', () => {
    const ws = worksOf([], [S('s1', { task: 'z', lastActivity: NOW - 9000 }), S('s2', { task: 'z' }), S('s3', { botId: 'orch', loose: true })])
    expect(ws.map((w) => w.key).sort()).toEqual(['s:s3', 't:z']); expect(ws.find((w) => w.key === 's:s3')!.botId).toBe('')
  })
  it('관리자 대화와 자동 대화는 답을 기다릴 때만 올라온다', () => {
    const quiet = worksOf([], [S('o', { botId: 'orch' }), S('r', { routine: 'x' })]); expect(quiet).toHaveLength(0)
    const ask = worksOf([], [S('r', { routine: 'x', state: 'awaiting_input' })]); expect(groupWorks(ask, NOW).wait.map((w) => w.key)).toEqual(['s:r'])
  })
  it('묶음 — 기다림 · 하는 중 · 확인할 것 · 대화 · 이레 지난 것', () => {
    const ws = worksOf([T('a'), T('b'), T('c')], [S('s1', { task: 'a', state: 'awaiting_input' }), S('s2', { task: 'b', state: 'running' }), S('s3', {}), S('s4', { lastActivity: NOW - FOLD_MS - 1 }), S('s5', { lastReplyAt: NOW - 5, readAt: NOW - 50 })])
    const g = groupWorks(ws, NOW)
    expect([g.wait, g.run, g.check, g.talk, g.old].map((l) => l.map((w) => w.key))).toEqual([['t:a'], ['t:b'], ['s:s5'], ['s:s3'], ['s:s4']])
    expect([...liftedIds(g)].sort()).toEqual(['a', 'b'])
  })
  it('지난 대화가 답을 기다리면 그 할 일이 «내 답을 기다려요» 에 선다', () => {
    const ws = worksOf([T('a')], [S('s1', { task: 'a', state: 'awaiting_input', lastActivity: NOW - 9000 }), S('s2', { task: 'a' })])
    expect(groupWorks(ws, NOW).wait[0].pastWait?.id).toBe('s1')
  })
  it('인박스의 일은 프로젝트 없음이다', () => { expect(worksOf([T('a', { botId: '__inbox' })], [], '__inbox')[0].botId).toBe('') })
})
