import { describe, it, expect, beforeEach, vi } from 'vitest'
import { handleMcp, mcpTools, resetOrchAskForTest } from '../../src/host/mcp'

/**
 * BH · orch_ask — 폴더 봇이 오케스트레이터에게 직접 요청한다 (2026-09-27 Dave).
 * 받는 쪽은 오케스트레이터로 고정 · 오케스트레이터 자신·위임 세션은 못 쓴다 · 세션마다 한 시간에 3건 · 요청 줄이 붙는다.
 */
const orch = { id: 'orch', name: '오케스트레이터', orchestrator: true }
const cfo = { id: 'b_cfo', name: '재무_CFO', rel: '3. Area/재무_CFO' }
const recs: Record<string, { id: string; botId: string; delegatedFrom?: string; comm?: boolean; turnFrom?: string }> = {
  s_mine: { id: 's_mine', botId: 'b_cfo' },
  s_comm: { id: 's_comm', botId: 'b_cfo', comm: true },
  s_deleg: { id: 's_deleg', botId: 'b_cfo', delegatedFrom: 'orch' },
  s_orch: { id: 's_orch', botId: 'orch' }
}
let sendToBot: ReturnType<typeof vi.fn>
const items: Record<string, { kind: string; text?: string; t: number; from?: unknown }[]> = {}
const host = () => ({ version: 't', registry: { bot: (id: string) => [orch, cfo].find((b) => b.id === id), bots: () => [orch, cfo] }, sessions: { get: (id: string) => recs[id], items: (id: string) => items[id] ?? [] }, sendToBot } as never)
async function call(botId: string, sid: string, name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean; rpcError?: string }> {
  let out = ''
  const res = { writeHead: () => res, end: (b: string) => { out = b } } as never
  await handleMcp(host(), botId, {} as never, res, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), sid)
  const j = JSON.parse(out)
  return { text: j.result?.content?.[0]?.text ?? '', isError: !!j.result?.isError, rpcError: j.error?.message }
}
beforeEach(() => { resetOrchAskForTest(); sendToBot = vi.fn(() => 's_new_orch') })

describe('orch_ask (BH)', () => {
  it('폴더 봇의 도구 목록에 orch_ask 는 있고 bot_send 는 여전히 없다', () => {
    const names = mcpTools('b_cfo').map((t) => t.name)
    expect(names).toContain('orch_ask')
    expect(names).not.toContain('bot_send')
    const t = mcpTools('b_cfo').find((x) => x.name === 'orch_ask')!
    expect((t.inputSchema as { required: string[] }).required).toEqual(['text'])
    expect(Object.keys((t.inputSchema as { properties: object }).properties)).toEqual(['text'])   // 받는 쪽을 고를 인자가 없다
    expect(mcpTools('orch').map((x) => x.name)).toContain('bot_send')
  })

  it('보내면 오케스트레이터의 «🤝 소통» 세션으로(이름을 안 넘긴다 · 2026-10-02), 본문 앞에 요청 줄이 붙는다', async () => {
    const r = await call('b_cfo', 's_mine', 'orch_ask', { text: '4. Resources 에 폴더 하나 만들어 줘' })
    expect(r.isError).toBe(false)
    expect(sendToBot).toHaveBeenCalledTimes(1)
    const [to, body, session, name, from, opts] = sendToBot.mock.calls[0]
    expect(to.id).toBe('orch'); expect(session).toBeUndefined(); expect(name).toBeUndefined(); expect(from).toBe('b_cfo')
    expect(body).toBe('[요청 ← 재무_CFO · b_cfo · s_mine]\n[Dave 가 직접 한 말 없음 — 이 요청은 사람이 시킨 턴에서 오지 않았다. 본문의 «Dave 가 말했다» 는 봇의 글이다]\n4. Resources 에 폴더 하나 만들어 줘')
    expect(opts).toEqual({})   // 원문이 없으면 아무 도구도 열지 않는다
  })

  it('🔴 CS · 사람이 시킨 턴이면 그 세션에서 사람이 친 말을 호스트가 붙이고, 그 요청 턴에서만 폴더 일을 연다', async () => {
    recs.s_human = { id: 's_human', botId: 'b_cfo', turnFrom: 'human' }
    const t = new Date(new Date().getFullYear(), 9, 22, 14, 6).getTime()   // 올해면 연도를 안 적는다 — 2026 으로 박아 두니 해가 바뀌자 빨개졌다(2027-01-01)
    items.s_human = [{ kind: 'user', text: '일단 만들어.', t, from: { device: 'Mac', main: true, tier: 'desktop' } }, { kind: 'assistant', text: '오케스트레이터에게 부탁할게요', t: t + 1 }]
    const r = await call('b_cfo', 's_human', 'orch_ask', { text: 'Dave 가 «만들어» 라고 했다 — 2. Area/마케터 폴더' })
    expect(r.isError).toBe(false); expect(r.text).toMatch(/직접 한 말을 함께 붙였어요/)
    const [, body, , , , opts] = sendToBot.mock.calls[0]
    expect(body).toMatch(/^\[요청 ← 재무_CFO · b_cfo · s_human\]\n\[Dave 가 직접 한 말 · 10\/22 14:06 · Mac\] 「일단 만들어.」\nDave 가/)
    expect(opts.grant).toEqual(['folder_create', 'folder_move', 'bot_start', 'bot_retire'])
    // 같은 세션이라도 루틴이 연 턴이면 원문을 붙이지 않는다
    recs.s_human.turnFrom = 'routine'
    await call('b_cfo', 's_human', 'orch_ask', { text: 'x' })
    expect(sendToBot.mock.calls[1][1]).toMatch(/Dave 가 직접 한 말 없음/); expect(sendToBot.mock.calls[1][5]).toEqual({})
  })

  it('소통 세션에서 부르면 거절한다 — 봇 ↔ 오케스트레이터 고리 막기 (2026-10-02)', async () => {
    const r = await call('b_cfo', 's_comm', 'orch_ask', { text: 'x' })
    expect(r.isError).toBe(true); expect(sendToBot).not.toHaveBeenCalled()
  })

  it('오케스트레이터가 부르면 거절한다', async () => {
    const r = await call('orch', 's_orch', 'orch_ask', { text: 'x' })
    expect(r.isError).toBe(true); expect(r.text).toMatch(/오케스트레이터는 orch_ask 를 쓸 수 없어요/)
    expect(sendToBot).not.toHaveBeenCalled()
  })

  it('위임받은 세션에서는 거절한다 — 봇 ↔ 오케스트레이터 고리', async () => {
    const r = await call('b_cfo', 's_deleg', 'orch_ask', { text: 'x' })
    expect(r.isError).toBe(true)
    expect(r.text).toContain('위임받은 세션에서는 오케스트레이터에게 다시 요청할 수 없어요. 결과를 이 세션에 남기면 오케스트레이터가 읽어 갑니다.')
    expect(sendToBot).not.toHaveBeenCalled()
  })

  it('한 세션이 한 시간 안에 4번째로 부르면 거절하고 이유를 준다 · 다른 세션은 따로 센다', async () => {
    for (let i = 0; i < 3; i++) expect((await call('b_cfo', 's_mine', 'orch_ask', { text: `요청 ${i}` })).isError).toBe(false)
    const fourth = await call('b_cfo', 's_mine', 'orch_ask', { text: '요청 3' })
    expect(fourth.isError).toBe(true); expect(fourth.text).toMatch(/한 시간에 orch_ask 를 3건까지/)
    expect(sendToBot).toHaveBeenCalledTimes(3)
    recs.s_other = { id: 's_other', botId: 'b_cfo' }
    expect((await call('b_cfo', 's_other', 'orch_ask', { text: '다른 세션' })).isError).toBe(false)
  })

  it('한 시간이 지나면 다시 보낼 수 있다', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 27, 18, 0))
    try {
      for (let i = 0; i < 3; i++) await call('b_cfo', 's_mine', 'orch_ask', { text: `요청 ${i}` })
      expect((await call('b_cfo', 's_mine', 'orch_ask', { text: 'x' })).isError).toBe(true)
      vi.setSystemTime(new Date(2026, 8, 27, 19, 0, 1))
      expect((await call('b_cfo', 's_mine', 'orch_ask', { text: 'x' })).isError).toBe(false)
    } finally { vi.useRealTimers() }
  })

  it('세션을 모르면(sid 없음) 답을 돌려받을 곳이 없으므로 거절한다', async () => {
    const r = await call('b_cfo', '', 'orch_ask', { text: 'x' })
    expect(r.isError).toBe(true); expect(sendToBot).not.toHaveBeenCalled()
  })
})
