import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Bot } from '../../src/core/types'
import { transition } from '../../src/core/stateMachine'

/**
 * AO · 답을 기다리던 중에 Claude 프로세스가 밖에서 끝났다 (2026-12-21 Dave: «askuserquestion 에서 오류가 나자 …
 * 다음 메시지도 못보내게 되어 있어» · 스크린샷_1442). 카드는 워커와 함께 사라졌는데 상태만 «답 기다림» 으로 남아
 * 새 말은 대기열에 묶이고, 멈추기 · 이어 보내기도 듣지 않았다.
 */
let SessionManager: typeof import('../../src/host/session').SessionManager
const sms: InstanceType<typeof SessionManager>[] = []
beforeAll(async () => {
  process.env.FOLDERBOT_DATA = mkdtempSync(join(tmpdir(), 'fb-orphan-'))
  process.env.FOLDERBOT_CLI_BIN = join(process.cwd(), 'test/fixtures/stub-claude.mjs')
  ;({ SessionManager } = await import('../../src/host/session'))
})
afterAll(() => { for (const sm of sms) for (const r of sm.list()) sm.hibernate(r.id) })
const bot: Bot = { id: 'b1', rel: '2. Projects/b1', abs: tmpdir(), name: 'b1', section: '2. Projects', orchestrator: false, startedAt: 0, vendor: 'claude', routines: [] } as unknown as Bot
const until = async (f: () => boolean, ms = 6000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 30)) } }
type W = { proc: { pid: number }; alive: boolean }
const workerOf = (sm: InstanceType<typeof SessionManager>, id: string) => (sm as unknown as { workers: Map<string, W> }).workers.get(id)
async function asking() {
  const sm = new SessionManager(); sm.botOf = () => bot; sms.push(sm)
  const r = sm.create(bot, 'x')
  sm.send(r, bot, '미룬질문')
  await until(() => r.state === 'awaiting_input' && sm.pendingOf(r.id).length === 1)
  return { sm, r }
}
const texts = (sm: InstanceType<typeof SessionManager>, id: string, kind: string) => sm.items(id).filter((i) => i.kind === kind).map((i) => (i as { text: string }).text)

describe('상태 기계 — 워커가 없으면 «일하는 중» 도 «답 기다림» 도 없다', () => {
  it.each([0, 143, 137, null])('답 기다림 + 종료 %s → 쉬는 중', (code) => {
    expect(transition('awaiting_input', { kind: 'process_exited', code })).toBe('idle')
  })
  it('도는 중에 신호로 죽어도(code null) 풀린다 · 끝난 세션은 그대로', () => {
    expect(transition('running', { kind: 'process_exited', code: null })).toBe('idle')
    expect(transition('running', { kind: 'process_exited', code: 0 })).toBe('done')
    for (const code of [0, 143, 137, null]) expect(transition('done', { kind: 'process_exited', code })).toBe('done')
  })
})

describe('답을 기다리던 워커가 밖에서 끝났다', () => {
  it('상태가 풀리고, 무엇을 물었는지 남고, 다음 말이 바로 나간다', async () => {
    const { sm, r } = await asking()
    process.kill(workerOf(sm, r.id)!.proc.pid, 'SIGTERM')
    await until(() => !workerOf(sm, r.id))
    expect(r.state).toBe('idle'); expect(sm.mustWait(r)).toBe(false); expect(r.activity).toBeUndefined(); expect(r.inflight).toBeUndefined()
    const note = texts(sm, r.id, 'system').at(-1)!
    expect(note).toContain('미룬 질문은 무엇으로 할까요?'); expect(note).toContain('예 안')
    expect(sm.sendFromBot(r, bot, { text: '되읊어: 다음 말', from: 'orch', t: 1 })).toBe('sent')
    await until(() => r.state === 'done')
  }, 15000)
  it('대기열에 있던 말은 스스로 나간다', async () => {
    const { sm, r } = await asking()
    sm.enqueue(r, { text: '되읊어: 줄 선 말', from: 'orch', t: 1 })
    process.kill(workerOf(sm, r.id)!.proc.pid, 'SIGTERM')
    await until(() => texts(sm, r.id, 'user').includes('되읊어: 줄 선 말') && r.state === 'done')
  }, 15000)
  it('워커 없이 «답 기다림» 으로 남은 세션도 멈추기로 풀리고, 이어 보내기가 듣는다', async () => {
    const { sm, r } = await asking()
    ;(sm as unknown as { workers: Map<string, W> }).workers.get(r.id)!.proc.pid && sm.hibernate(r.id)
    r.state = 'awaiting_input'; r.queue = [{ text: '되읊어: 왜 안되니?', from: 'orch', t: 1 }]
    sm.interrupt(r, true)
    expect(r.state).toBe('idle'); expect(r.held).toBe(true); expect(r.stopping).toBeUndefined()
    sm.resume(r)
    await until(() => texts(sm, r.id, 'user').includes('되읊어: 왜 안되니?') && r.state === 'done')
  }, 15000)
})
