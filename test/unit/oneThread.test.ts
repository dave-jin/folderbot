import { describe, expect, it } from 'vitest'
import { COMPACT_TEXT, isBotSend, isCompactLine, laterSends, orchTaskRows, prevTopic, resolveBot, sendSid, taskPhase } from '../../src/core/oneThread'
import { buildRows } from '../../src/core/chatRows'
import type { Bot, ChatItem, SessionInfo } from '../../src/core/types'

type Tool = Extract<ChatItem, { kind: 'tool' }>
const bs = (id: string, t: number, bot: string, result?: string, isError?: boolean): Tool => ({ id, t, kind: 'tool', name: 'mcp__folderbot__bot_send', summary: '', input: { bot, text: '해 줘' }, result, isError })
const sess = (o: Partial<SessionInfo>): SessionInfo => ({ id: 's_a', botId: 'b1', name: '🤝 소통', state: 'idle', cliSessionId: null, createdAt: 0, lastActivity: 0, alive: true, hibernated: false, pending: [], lastError: null, ...o } as SessionInfo)
const bot = (o: Partial<Bot>): Bot => ({ id: 'b1', name: '제품_Rondo', displayName: 'Rondo', rel: '3. Area/제품_Rondo', abs: '/v/3. Area/제품_Rondo', color: '#fff', routines: [], ...o } as Bot)

describe('ON · 한 줄기 오케스트레이터 — 작업 카드', () => {
  it('bot_send 의 bot 칸은 id · 상대 경로 · 이름 · 표시 이름 · 폴더 이름으로 풀리고, 못 풀면 지어내지 않는다', () => {
    const bots = [bot({}), bot({ id: 'orch', name: '오케스트레이터', displayName: '오케스트레이터', rel: '', orchestrator: true })]
    for (const k of ['b1', '3. Area/제품_Rondo', '제품_Rondo', 'Rondo']) expect(resolveBot(k, bots)?.id).toBe('b1')
    expect(resolveBot('없는봇', bots)).toBeUndefined()
    expect(resolveBot(3, bots)).toBeUndefined()
  })

  it('맡긴 세션 id 는 호스트 결과 글 끝에서 읽는다 — 큐에 넣었어도 같은 꼴', () => {
    expect(sendSid(bs('t1', 1, 'b1', '보냈어요 · 세션 s_abc123'))).toBe('s_abc123')
    expect(sendSid(bs('t1', 1, 'b1', '큐에 넣었어요 — 지금 다른 일을 하는 중 (대기 2개) · 세션 s_q1w2e3'))).toBe('s_q1w2e3')
    expect(sendSid(bs('t1', 1, 'b1'))).toBeUndefined()
  })

  it('🔴 본 줄기에 떠오르는 둘 — 승인을 기다리면 «승인 필요», 맡긴 뒤 답이 오면 «끝났어요»', () => {
    const it1 = bs('t1', 100, 'b1', '보냈어요 · 세션 s_a')
    expect(taskPhase(it1, sess({ state: 'awaiting_input' }), 1)).toBe('wait')
    expect(taskPhase(it1, sess({ state: 'running' }), 0)).toBe('run')
    expect(taskPhase(it1, sess({ state: 'idle', lastReplyAt: 150 }), 0)).toBe('done')
    expect(taskPhase(it1, sess({ state: 'idle', lastReplyAt: 50 }), 0)).toBe('sent')   // 옛 답은 이 일의 답이 아니다
    expect(taskPhase(bs('t2', 100, 'b1'), undefined, 0)).toBe('sending')
    expect(taskPhase(bs('t3', 100, 'b1', '봇을 못 찾았어요', true), undefined, 0)).toBe('err')
    expect(taskPhase(it1, undefined, 0)).toBe('gone')
    expect(taskPhase(bs('t4', 100, 'b1', '큐에 넣었어요 — (대기 1개) · 세션 s_a'), sess({ state: 'idle' }), 0)).toBe('queued')
  })

  it('🔴 소통 세션은 봇마다 하나 — 같은 세션에 뒤로 또 맡겼으면 앞 카드는 지금 상태 대신 «답이 왔나» 만 본다', () => {
    const items: ChatItem[] = [bs('t1', 100, 'b1', '보냈어요 · 세션 s_a'), bs('t2', 200, 'b2', '보냈어요 · 세션 s_b'), bs('t3', 300, 'b1', '보냈어요 · 세션 s_a')]
    const later = laterSends(items)
    expect([...later]).toEqual(['t1'])
    expect(taskPhase(items[0] as Tool, sess({ state: 'awaiting_input' }), 1, true)).toBe('sent')
    expect(taskPhase(items[0] as Tool, sess({ state: 'running', lastReplyAt: 250 }), 0, true)).toBe('done')
  })

  it('bot_send 는 기계 묶음에서 꺼내 제 줄로 선다 — 다른 도구는 그대로 접힌다', () => {
    const items: ChatItem[] = [{ id: 'r1', t: 1, kind: 'tool', name: 'Read', summary: 'a' }, bs('t1', 2, 'b1', '보냈어요 · 세션 s_a'), { id: 'r2', t: 3, kind: 'tool', name: 'Grep', summary: 'b' }]
    const rows = buildRows(items, null)
    expect(rows.map((r) => r.k)).toEqual(['group', 'item', 'group'])
    expect(rows[1].k === 'item' && isBotSend(rows[1].it)).toBe(true)
  })
})

describe('ON · «작업» 목록', () => {
  const NOW = new Date(2026, 11, 3, 15, 0).getTime()
  const today = new Date(2026, 11, 3, 9, 0).getTime(), yday = new Date(2026, 11, 2, 9, 0).getTime()
  it('세 덩이 — 볼트 전체의 기다림 · 내가 맡긴 일과 루틴 가운데 도는 것 · 오늘 끝난 것', () => {
    const all = [
      sess({ id: 'w1', botId: 'b1', state: 'awaiting_input', lastActivity: 5 }),                      // 남의 세션도 «내 답을 기다림» 에는 선다
      sess({ id: 'm1', botId: 'b2', comm: true, delegatedFrom: 'orch', state: 'running' }),
      sess({ id: 'm2', botId: 'b3', comm: true, delegatedFrom: 'orch', state: 'idle', lastReplyAt: today }),
      sess({ id: 'm3', botId: 'b3', delegated: true, delegatedFrom: 'orch', state: 'idle', lastReplyAt: yday }),   // 어제 끝난 것은 안 선다
      sess({ id: 'r1', botId: 'b4', routine: '아침 점검', state: 'idle', lastReplyAt: today + 1 }),
      sess({ id: 'h1', botId: 'b4', state: 'running' }),                                                // 사람이 연 세션이 도는 것은 «작업» 이 아니다
      sess({ id: 'o1', botId: 'orch', comm: true, delegatedFrom: 'reports', state: 'running' }),        // 오케스트레이터 자신의 소통 세션은 빠진다
      sess({ id: 'p1', botId: 'b5', comm: true, delegatedFrom: 'b9', state: 'running' }),               // 다른 봇이 맡긴 것은 내 일이 아니다
    ]
    const g = orchTaskRows(all, 'orch', NOW)
    expect(g.wait.map((r) => r.s.id)).toEqual(['w1'])
    expect(g.run.map((r) => r.s.id)).toEqual(['m1'])
    expect(g.done.map((r) => [r.s.id, r.why])).toEqual([['r1', 'routine'], ['m2', 'mine']])
  })
})

describe('ON · 이전 주제 · 압축 줄', () => {
  it('이전 주제는 지금 주제 바로 앞에 만든 채팅 세션', () => {
    const chat = [sess({ id: 'a', name: '주제 1', createdAt: 1 }), sess({ id: 'c', name: '주제 3', createdAt: 3 }), sess({ id: 'b', name: '주제 2', createdAt: 2 })]
    expect(prevTopic(chat, 'c')?.id).toBe('b')
    expect(prevTopic(chat, 'a')).toBeUndefined()
    expect(prevTopic(chat, undefined)).toBeUndefined()
  })
  it('압축 줄은 호스트의 «자동 압축 —» 줄과 압축 경계 줄 둘 — 다른 시스템 줄은 아니다', () => {
    expect(isCompactLine({ id: 's', t: 1, kind: 'system', text: COMPACT_TEXT })).toBe(true)
    expect(isCompactLine({ id: 's', t: 1, kind: 'system', text: '자동 압축 — 컨텍스트 85%. 지난 내용을 요약해 토큰을 줄여요.' })).toBe(true)
    expect(isCompactLine({ id: 's', t: 1, kind: 'system', text: '다시 시도해요' })).toBe(false)
  })
})
