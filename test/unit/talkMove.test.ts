import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Bot } from '../../src/core/types'
import { curTalk, movedPrelude, ofOrch } from '../../src/core/loose'
import { cardChannel } from '../../src/core/contextSegment'
import { mcpTools } from '../../src/host/mcp'
import { DraftStore } from '../../src/host/drafts'

/** OT · 대화 하나 옮기기 (2027-01-02) — 기획 «할 일 하나에 대화 하나» 1단계 */
let S: typeof import('../../src/host/session'), cfg: string
const sms: InstanceType<typeof S.SessionManager>[] = []
const dir = (n: string) => mkdtempSync(join(tmpdir(), `fb-tm-${n}-`))
const mkBot = (id: string, name = id): Bot => ({ id, rel: name, abs: dir(id), name, section: '', orchestrator: id === 'orch', startedAt: 0, vendor: 'claude', routines: [] }) as unknown as Bot
let bots: Bot[]
beforeAll(async () => {
  process.env.FOLDERBOT_DATA = dir('data'); cfg = dir('cfg'); process.env.CLAUDE_CONFIG_DIR = cfg
  process.env.FOLDERBOT_CLI_BIN = join(process.cwd(), 'test/fixtures/stub-claude.mjs')
  S = await import('../../src/host/session'); bots = [mkBot('orch', '오케스트레이터'), mkBot('a', '강의'), mkBot('b', '이사')]
})
afterAll(() => { for (const sm of sms) for (const r of sm.list()) sm.hibernate?.(r.id) })
const mk = () => { const sm = new S.SessionManager(); sm.botOf = (id) => bots.find((b) => b.id === id); sms.push(sm); return sm }
const until = async (f: () => boolean, ms = 8000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 40)) } }
const slug = (c: string) => c.replace(/[^a-zA-Z0-9]/g, '-')
const put = (cwd: string, sid: string, text: string, t: number) => { const d = join(cfg, 'projects', slug(cwd)); mkdirSync(d, { recursive: true }); const f = join(d, `${sid}.jsonl`); writeFileSync(f, text); utimesSync(f, t, t); return f }

describe('carryTranscript — 가장 새 기록으로 잇는다', () => {
  it('🔴 옮겼다가 되돌리면 그사이 한 말이 든 새 기록이 옛 자리를 덮는다', () => {
    const A = dir('x'), B = dir('y'), f = put(A, 'c1', '하나\n', 1000); put(B, 'c1', '하나\n둘\n', 2000)
    expect(S.carryTranscript(A, 'c1')).toBe(true); expect(readFileSync(f, 'utf8')).toBe('하나\n둘\n')
    expect(S.carryTranscript(A, 'c1')).toBe(false)   // 같은 기록을 또 덮지 않는다
  })
  it('지금 자리가 더 새것이면 건드리지 않는다', () => {
    const A = dir('x'), B = dir('y'), f = put(A, 'c2', '하나\n둘\n셋\n', 3000); put(B, 'c2', '하나\n', 1000)
    expect(S.carryTranscript(A, 'c2')).toBe(false); expect(readFileSync(f, 'utf8')).toContain('셋')
  })
  it('🔴 두 자리의 기록이 갈라졌으면 덮기 전에 사본을 남긴다 — 이어 쓴 것뿐이면 안 남긴다', () => {
    const A = dir('x'), B = dir('y'), at = join(cfg, 'projects', slug(A)); put(A, 'c3', '하나\n둘\n', 1000); put(B, 'c3', '하나\n터미널에서 한 말\n', 2000)
    expect(S.carryTranscript(A, 'c3')).toBe(true); const kept = readdirSync(at).filter((f) => f.startsWith('c3.') && f !== 'c3.jsonl'); expect(kept).toHaveLength(1)
    expect(kept[0].endsWith('.jsonl')).toBe(false); expect(readFileSync(join(at, kept[0]), 'utf8')).toBe('하나\n둘\n')   // `.jsonl` 로 끝나면 CLI 가 다른 대화로 센다
    const C = dir('z'), c = join(cfg, 'projects', slug(C)); put(C, 'c4', '하나\n', 1000); put(B, 'c4', '하나\n둘\n', 2000); S.carryTranscript(C, 'c4'); expect(readdirSync(c)).toEqual(['c4.jsonl'])
  })
})

describe('SessionManager.moveTo', () => {
  it('쉬는 대화는 바로 옮긴다 — 자리 · 봇이 바뀌고 «항상 허용» 은 안 따라간다', () => {
    const sm = mk(), r = sm.create(bots[1], '강의안'); r.cliSessionId = 'c'; r.grants = { allow: ['Bash(ls)'] } as never; const got: string[] = []; sm.on('moved', (x, from) => got.push(`${from}>${x.botId}`))
    expect(sm.moveTo(r.id, bots[2])).toBe('moved'); expect(r).toMatchObject({ botId: 'b', cwd: bots[2].abs, cliSessionId: 'c', grants: undefined }); expect(got).toEqual(['a>b'])
    expect(sm.list('a').some((x) => x.id === r.id)).toBe(false); expect(sm.moveTo(r.id, bots[2])).toBe('same')
  })
  it('🔴 도는 중이면 끊지 않고 답이 끝난 뒤에 옮긴다. 기다리던 말은 새 자리에서 나간다', async () => {
    const sm = mk(), r = sm.create(bots[1], 'x'); sm.send(r, bots[1], '느린일 첫째'); expect(sm.moveTo(r.id, bots[2])).toBe('later'); expect(r.botId).toBe('a'); expect(sm.info(r).moving).toEqual({ botId: 'b' })
    await until(() => r.botId === 'b'); expect(r.moving).toBeUndefined(); expect(r.items.some((i) => i.kind === 'result')).toBe(true); expect(r.cwd).toBe(bots[2].abs)
  }, 12000)
  it('기다리는 동안 제자리로 다시 고르면 옮기기를 그만둔다', async () => {
    const sm = mk(), r = sm.create(bots[1], 'x'); sm.send(r, bots[1], '느린일'); sm.moveTo(r.id, bots[2]); expect(sm.moveTo(r.id, bots[1])).toBe('same'); expect(r.moving).toBeUndefined(); await until(() => r.state === 'done'); expect(r.botId).toBe('a')
  }, 12000)
  it('🔴 옮기기를 기다리던 대화를 지우면 옮기기도 끝난다 — 터지지 않는다', () => {
    const sm = mk(), r = sm.create(bots[1], 'x'), got: string[] = []; sm.on('moved', () => got.push('moved')); r.moving = { botId: 'b' }; sm.remove(r.id); expect(() => sm.settleMove(r)).not.toThrow(); expect(got).toEqual([])
  })
  it('옮긴 뒤 첫 말 앞에만 어디서 왔는지 알리고, 대화에는 사람 말 그대로 선다. 말 없이 되돌리면 안 알린다', () => {
    const sm = mk(), r = sm.create(bots[1], 'x'); r.cliSessionId = 'zz'; sm.moveTo(r.id, bots[2]); expect(r.movedFrom).toMatchObject({ botId: 'a', name: '강의' })
    sm.moveTo(r.id, bots[1]); expect(r.movedFrom).toBeUndefined()
    sm.moveTo(r.id, bots[2]); r.cliSessionId = null; sm.send(r, bots[2], '이어서 하자'); expect(r.movedFrom).toBeUndefined(); expect(r.items.filter((i) => i.kind === 'user').map((i) => (i as { text: string }).text)).toEqual(['이어서 하자'])
  })
  it('잇달아 옮겨도 옮긴 자취는 한 줄이다', () => {
    const sm = mk(), r = sm.create(bots[1], 'x'); r.items.push({ id: 'u', t: 1, kind: 'user', text: '안녕' }); sm.moveTo(r.id, bots[2]); sm.moveTo(r.id, bots[1]); expect(r.items.filter((i) => i.kind === 'system')).toHaveLength(1)
  })
  it('소통 · 채널 · 루틴은 옮기지 않는다', () => { const sm = mk(); expect(() => sm.moveTo(sm.commOf(bots[1], 'orch').id, bots[2])).toThrow('자동으로'); expect(() => sm.moveTo(sm.create(bots[1], 'r', { routine: '아침' }).id, bots[2])).toThrow('자동으로') })
})

describe('프로젝트 없는 대화', () => {
  it('🔴 오케스트레이터 자리에 있어도 오케스트레이터의 도구를 못 쓴다', () => {
    const t = mcpTools('orch', false, false, true).map((x) => x.name); for (const no of ['bot_send', 'folder_move', 'folder_create', 'bot_retire', 'bot_start', 'routine_add', 'orch_ask', 'bridge_send']) expect(t).not.toContain(no)
    expect(t).toEqual(expect.arrayContaining(['todo_add', 'vault_search', 'rondo_open'])); expect(mcpTools('orch').map((x) => x.name)).toContain('bot_send')
  })
  it('프로젝트에 들어가면 표시가 풀리고, 나오면 다시 선다', () => {
    const sm = mk(), r = sm.create(bots[0], 'x', { loose: true }); expect(ofOrch(sm.info(r))).toBe(false); sm.moveTo(r.id, bots[1]); expect(r.loose).toBeUndefined(); sm.moveTo(r.id, bots[0], true); expect(r.loose).toBe(true)
    sm.moveTo(r.id, bots[0]); expect(ofOrch(sm.info(r))).toBe(true)
  })
  it('🔴 첫 답이 끝나면 프로젝트를 한 번만 묻는다 — 보낸 기기가 적힌 사람 말도 사람 말이다 · 프로젝트에 든 대화는 묻지 않는다', async () => {
    const sm = mk(), got: string[] = []; sm.on('place', (r, first) => got.push(`${r.name}|${first}`)); const ph = { origin: 'remote', device: 'iPhone', tier: 'phone', touch: true, canOpenOnDevice: false, openMode: '' } as never
    const r = sm.create(bots[0], 'x', { loose: true }); sm.send(r, bots[0], '이사 견적 봐 줘', ph); await until(() => r.state === 'done'); expect(got.map((x) => x.split('|')[1])).toEqual(['이사 견적 봐 줘'])
    sm.send(r, bots[0], '둘째 말', ph); await until(() => r.items.filter((i) => i.kind === 'result').length === 2); expect(got).toHaveLength(1)
    const k = sm.create(bots[1], 'y'); sm.send(k, bots[1], '강의 일', ph); await until(() => k.state === 'done'); expect(got).toHaveLength(1)
  })
  it('상황판은 프로젝트 없는 대화를 조각내지 않는다', () => { expect(cardChannel({ botId: 'orch' })).toBe('orch'); expect(cardChannel({ botId: 'orch', loose: true })).toBe('folder') })
  it('옮겼다는 글에는 두 자리의 이름과 경로가 든다', () => { const t = movedPrelude({ name: '강의', abs: '/v/강의' }, { name: '이사', abs: '/v/이사' }); for (const x of ['«강의»', '/v/강의', '«이사»', '/v/이사']) expect(t).toContain(x) })
})

describe('할 일 하나에 대화 하나', () => {
  it('막 연 것이 지금 대화다. 없으면 마지막으로 말이 오간 것이고 나머지는 지난 대화다', () => {
    const a = { id: 1, createdAt: 1, lastActivity: 50 }, b = { id: 2, createdAt: 20, lastActivity: 30 }, c = { id: 3, createdAt: 60, lastActivity: 60, unsent: 'fill' }
    expect(curTalk([b, a]).cur).toBe(a); expect(curTalk([a, b, c])).toEqual({ cur: c, past: [a, b] }); expect(curTalk([])).toEqual({ cur: undefined, past: [] })
  })
  it('쓰다 만 글이 대화를 따라간다', () => { const d = new DraftStore(dir('dr')); d.set('a', 's_1', { text: '쓰던 글', attach: [], at: Date.now() }, 'm'); d.move('a', 'b', 's_1'); expect(d.get('a', 's_1')).toBeNull(); expect(d.get('b', 's_1')?.text).toBe('쓰던 글') })
})
