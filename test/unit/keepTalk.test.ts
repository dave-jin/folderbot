import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { handleMcp } from '../../src/host/mcp'

/** OT · 대화와 할 일 잇기 · 프로젝트 제안 — 호스트 하나를 실제로 세워 잰다 (2027-01-02) */
let host: InstanceType<typeof import('../../src/host/host').Host>, root: string, data: string
const until = async (f: () => boolean, ms = 10000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 40)) } }
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'fb-keep-')); data = mkdtempSync(join(tmpdir(), 'fb-keepd-')); process.env.FOLDERBOT_DATA = data; process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), 'fb-keepc-'))
  process.env.FOLDERBOT_CLI_BIN = join(process.cwd(), 'test/fixtures/stub-claude.mjs')
  mkdirSync(join(root, '0. Inbox')); for (const n of ['이사', '강의']) { mkdirSync(join(root, '1. Projects', n), { recursive: true }); writeFileSync(join(root, '1. Projects', n, 'CLAUDE.md'), `# ${n}\n`) }
  writeFileSync(join(root, '1. Projects/강의/todo.md'), '# 할 일\n\n- [ ] 강의안: 다듬기 📅 2099-01-01 <!-- t:abcd1234 -->\n')
  const { Host } = await import('../../src/host/host'); host = new Host({ port: 0, root, token: 'x', theme: 'black' } as never, '0')
  for (const n of ['이사', '강의']) host.registry.start(`1. Projects/${n}`)
})
afterAll(() => { for (const r of host.sessions.list()) host.sessions.hibernate?.(r.id) })
const id = (n: string) => host.registry.bots().find((b) => b.rel.endsWith(n))!.id, orch = () => host.registry.bot('orch')!

describe('tagTalk · keepTalk', () => {
  it('할 일을 알고 시작한다 — 이름은 할 일, 내용은 워커에게만', () => {
    const t = host.tagTalk({ task: 'abcd1234' }); expect(t).toMatchObject({ task: 'abcd1234', name: '강의안' }); expect(t.prelude).toContain('마감은 2099-01-01'); expect(host.tagTalk({ task: '../x' })).toEqual({})
  })
  it('프로젝트 없는 대화를 남기면 인박스에 적히고 번호로 이어진다 · 두 번 남겨도 한 줄', () => {
    const r = host.sessions.create(orch(), '이사 업체 비교', { loose: true }), k = host.keepTalk(r.id)
    expect(k).toMatchObject({ made: true, title: '이사 업체 비교' }); expect(md('')).toContain(`- [ ] 이사 업체 비교 <!-- t:${k.task} -->`); expect(host.sessions.get(r.id)!.task).toBe(k.task)
    expect(host.keepTalk(r.id, '2099-02-03')).toMatchObject({ made: false, task: k.task }); expect(md('').match(/이사 업체 비교/g)).toHaveLength(1); expect(md('')).toContain('2099-02-03')
    expect(host.moveSession(r.id, id('이사'))).toMatchObject({ how: 'moved', task: true }); expect(md('1. Projects/이사')).toContain(k.task); expect(host.sessions.get(r.id)).toMatchObject({ botId: id('이사'), loose: undefined })
  })
  const busy = (name: string, text = '느린일 길게') => { const r = host.sessions.create(orch(), name, { loose: true }); host.sessions.send(r, orch(), text); return r }
  const rest = (r: { id: string }) => { host.sessions.interrupt(host.sessions.get(r.id)!); return until(() => host.sessions.get(r.id)!.state !== 'running') }
  it('🔴 답하는 중에 옮겼다가 되돌리거나 다른 곳을 고르면 할 일과 대화가 함께 간다', async () => {
    const r = busy('되돌릴 일'), k = host.keepTalk(r.id), has = (rel: string) => md(rel).includes(k.task)
    expect(host.moveSession(r.id, id('이사'))).toMatchObject({ how: 'later', task: true }); expect(has('1. Projects/이사')).toBe(true)
    expect(host.moveSession(r.id, id('강의'))).toMatchObject({ task: true, from: id('이사') }); expect([has('1. Projects/이사'), has('1. Projects/강의')]).toEqual([false, true]); expect(host.sessions.get(r.id)!.moving).toEqual({ botId: id('강의') })
    expect(host.moveSession(r.id, 'inbox')).toMatchObject({ task: true }); expect([has('1. Projects/강의'), has('')]).toEqual([false, true]); expect(host.sessions.get(r.id)).toMatchObject({ loose: true, moving: undefined }); await rest(r)
    expect(host.sessions.get(r.id)!.loose).toBe(true)
  }, 15000)
  it('🔴 옮기기를 기다리는 동안 할 일로 남기면 갈 프로젝트에 적힌다 — 사람이 눌러도, 봇이 적어도', async () => {
    const a = busy('누른 일'); host.moveSession(a.id, id('이사')); expect(host.keepTalk(a.id).folder).toBe('이사'); expect(md('1. Projects/이사')).toContain('누른 일'); expect(md('')).not.toContain('누른 일')
    const b = busy('봇이 적을 일'); host.moveSession(b.id, id('이사')); let out = ''
    await handleMcp(host, 'orch', {} as never, { writeHead() { return this }, end(s?: string) { out = s ?? '' } } as never, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'todo_propose', arguments: { title: '봇이 적은 줄' } } }), b.id)
    expect(out).toContain('제안으로'); expect(md('1. Projects/이사')).toContain('봇이 적은 줄'); expect(md('')).not.toContain('봇이 적은 줄'); await rest(a); await rest(b)
  }, 15000)
  it('🔴 관리자 자리의 주소라도 그 대화가 관리자 대화가 아니면 관리자 도구를 안 연다 — 프로젝트로 옮겼거나 지운 뒤의 옛 주소', async () => {
    const tools = async (sid: string) => { let out = ''; await handleMcp(host, 'orch', {} as never, { writeHead() { return this }, end(s?: string) { out = s ?? '' } } as never, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }), sid); return (JSON.parse(out).result.tools as { name: string }[]).map((t) => t.name) }
    const o = host.sessions.create(orch(), '관리'), r = host.sessions.create(orch(), 'x', { loose: true }); expect(await tools(o.id)).toContain('folder_move'); expect(await tools(r.id)).not.toContain('folder_move')
    host.moveSession(r.id, id('이사')); expect(await tools(r.id)).not.toContain('folder_move'); host.sessions.remove(r.id); expect(await tools(r.id)).not.toContain('folder_move')
  })
  it('새로 시작하면 앞의 것과 같은 일이 된다 — 할 일로 안 남긴 대화도', () => {
    const a = host.sessions.create(orch(), '아이디어', { loose: true }), t = host.tagTalk({ after: a.id })
    expect(t.task).toBeTruthy(); expect(host.sessions.get(a.id)!.task).toBe(t.task); expect(t).toMatchObject({ name: '아이디어' }); expect(md('')).not.toContain('아이디어')
  })
  it('🔴 오케스트레이터와 나눈 대화는 할 일로 남기지 않는다', () => { const r = host.sessions.create(orch(), '관리'); expect(() => host.keepTalk(r.id)).toThrow() })
})

describe('프로젝트 제안', () => {
  const ask = async (text: string, loose = true) => { const r = host.sessions.create(loose ? orch() : host.registry.bot(id('강의'))!, '새 대화', loose ? { loose: true } : {}); host.sessions.send(r, loose ? orch() : host.registry.bot(id('강의'))!, text); await until(() => r.state !== 'running' && r.items.some((i) => i.kind === 'result')); return r }
  it('첫 답 뒤에 권하고, 넣으면 대화가 옮겨 가고, 되돌리면 다시 묻지 않는다', async () => {
    const r = await ask('이사 견적 받을 곳 셋만'); await until(() => !!r.guess?.to); expect(host.sessions.info(r).guess).toEqual({ to: id('이사'), why: '«이사» 이야기가 나와요' })
    expect(host.answerGuess(r.id, 'put')).toMatchObject({ to: id('이사') }); await until(() => r.botId === id('이사')); expect(host.sessions.info(r).guess).toBeUndefined()
    host.answerGuess(r.id, 'undone'); await until(() => !!r.loose); expect(host.sessions.info(r).guess).toBeUndefined(); expect(host.guesses.stats()).toMatchObject({ shown: 1, undone: 1 })
  })
  it('🔴 확신이 모자라면 · 프로젝트 안의 대화면 묻지 않는다', async () => {
    const a = await ask('이사 애매한 이야기'), b = await ask('이사 이야기', false); await until(() => !!a.guess?.asked); await new Promise((r) => setTimeout(r, 1200))
    expect(a.guess?.to).toBeUndefined(); expect(b.guess).toBeUndefined()
  })
})
