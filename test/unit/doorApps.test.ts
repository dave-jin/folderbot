import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DOOR_APPS, DOOR_SERVER, appPaste } from '../../src/core/doorApps'
import { DoorApps, type Ran } from '../../src/host/doorApps'
import { doorBridge } from '../../src/host/doorBridge'
import { MemSecrets } from '../../src/host/gauth'
import type { TaskTools } from '../../src/host/taskTools'
import { TodoDoor } from '../../src/host/todoDoor'

/** TK-3 · 앱 연결 — 진짜 창구 서버와 진짜 열쇠 파일. 앱 설정(claude)과 열쇠고리만 흉내 낸다 */
let dir: string, door: TodoDoor, box: MemSecrets, apps: DoorApps, port: number, clock: number, logs: string[], ran: string[][], claude: (a: string[]) => Ran, has: boolean, cmd: string
const freePort = () => new Promise<number>((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => ok(p)) }) })
const names = () => door.keys.list().map((k) => k.name)
const make = () => { apps = new DoorApps({ door, secrets: box, cli: { command: cmd, args: [] }, claude: async (a) => { ran.push(a); return claude(a) }, hasClaude: () => has, log: (s) => logs.push(s) }) }
const link = (n: string) => apps.view().links.find((l) => l.name === n)
/** 앱이 하듯 다리에 말을 넣고 나온 줄을 받는다 */
const talk = async (app: string, msgs: unknown[], url = `http://127.0.0.1:${port}/mcp`) => { const out: string[] = []; await doorBridge({ input: Readable.from(msgs.map((m) => `${typeof m === 'string' ? m : JSON.stringify(m)}\n`)), out: (l) => out.push(l), url, key: () => box.get(app), version: '9.9.9' }); return out.map((l) => JSON.parse(l)) }
const hi = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, add = (title = '계산서') => ({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'folderbot_todo_add', arguments: { title, source: '메일' } } })
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'fb-apps-')); clock = new Date(2027, 1, 1, 10).getTime(); logs = []; ran = []; has = true; cmd = '/Applications/Folder Bot.app/Contents/Resources/folderbot'; claude = () => ({ code: 0, out: 'ok' }); box = new MemSecrets(); port = await freePort()
  door = new TodoDoor({ dir, port, version: '9.9.9', tasks: { add: () => ({ same: false, folder: '인박스' }), folder: () => {}, list: () => [] } as unknown as TaskTools, folders: () => [{ name: '강의', rel: '1. Projects/강의' }], log: (s) => logs.push(s), now: () => clock, slowMs: 0 }); door.start(60_000); make()
})
afterEach(() => door.stop())

describe('TK-3 · 잇기', () => {
  it('Claude Code 는 앱이 설정에 바로 넣고, 창구도 기다리지 않고 열린다', async () => {
    const r = await apps.connect('claude-code'); expect(r).toEqual({ name: 'Claude Code', paste: undefined })
    expect(ran).toEqual([['mcp', 'add', '--scope', 'user', DOOR_SERVER, '--', cmd, 'todo-mcp', 'claude-code']]); const [a] = await talk('claude-code', [hi]); expect(a.result.serverInfo.name).toBe('folderbot-todo')
  })
  it('열쇠 글자는 화면 · 붙여 넣을 글 · 명령 인자 · 로그 · 파일 어디에도 없다', async () => {
    const seen: unknown[] = []; for (const a of DOOR_APPS) { seen.push(await apps.connect(a.id)); seen.push(await box.get(a.id).then((k) => { expect(k).toMatch(/^fbt_/); return 0 })) }
    const all = JSON.stringify([seen, apps.view(), ran, logs]) + readdirSync(dir).map((f) => readFileSync(join(dir, f), 'utf8')).join(''); expect(all).not.toContain('fbt_')
  })
  it('같은 앱을 다시 눌러도 쓰던 열쇠가 그대로다 — 이미 이은 앱이 끊기지 않는다', async () => {
    await apps.connect('grok-bot'); const k = await box.get('grok-bot'); const again = await apps.connect('grok-bot'); expect(await box.get('grok-bot')).toBe(k); expect(names()).toEqual(['Grok Bot']); expect(again.paste).toContain('todo-mcp, grok-bot')
  })
  it('열쇠고리에서 열쇠가 사라졌으면 새로 만들어 하나만 남긴다 · 두 번 함께 눌러도 하나다', async () => {
    await apps.connect('grok-bot'); await box.del('grok-bot'); await Promise.all([apps.connect('grok-bot'), apps.connect('grok-bot')]); expect(names()).toEqual(['Grok Bot']); expect((await talk('grok-bot', [hi]))[0].result).toBeTruthy()
  })
  it('손으로 만든 같은 이름의 열쇠는 건드리지 않는다', async () => { const own = door.keys.add('Grok Bot'); await apps.connect('grok-bot'); expect(names()).toEqual(['Grok Bot', 'Grok Bot 2']); expect(door.keys.find(own)?.name).toBe('Grok Bot') })
  it('이미 적힌 설정이 있으면 지금 경로로 고쳐 적는다', async () => {
    let had = true; claude = (a) => (a[1] === 'remove' ? ((had = false), { code: 0, out: '' }) : had ? { code: 1, out: `MCP server ${DOOR_SERVER} already exists in user config` } : { code: 0, out: '' })
    await apps.connect('claude-code'); expect(ran.map((a) => a[1])).toEqual(['add', 'remove', 'add'])
  })
  it('가운데서 틀어지면 열쇠를 남기지 않는다 — Claude 가 못 적음 · 열쇠고리가 잠김 · 안 깔림 · 옮기지 않은 앱', async () => {
    claude = () => ({ code: 1, out: 'Invalid configuration\n둘째 줄' }); await expect(apps.connect('claude-code')).rejects.toThrow('Invalid configuration'); expect(names()).toEqual([]); expect(await box.get('claude-code')).toBeNull()
    box.set = async () => { throw new Error('열쇠고리에 못 적었어요') }; await expect(apps.connect('grok-bot')).rejects.toThrow('열쇠고리'); expect(names()).toEqual([])
    has = false; await expect(apps.connect('claude-code')).rejects.toThrow('찾지 못했어요'); cmd = '/private/var/folders/x/AppTranslocation/1/d/Folder Bot.app/Contents/Resources/folderbot'; make(); await expect(apps.connect('grok-bot')).rejects.toThrow('응용 프로그램'); expect(names()).toEqual([])
    await expect(apps.connect('codex')).rejects.toThrow('모르는 앱')
  })
  it('이미 이은 Claude 를 다시 넣다 틀어지면 쓰던 열쇠는 남긴다', async () => { await apps.connect('claude-code'); claude = () => ({ code: 1, out: 'x' }); await expect(apps.connect('claude-code')).rejects.toThrow(); expect(names()).toEqual(['Claude Code']) })
  it('붙여 넣을 글', () => {
    const cli = { command: cmd, args: [] }; expect(JSON.parse(appPaste('other', cli)!)).toEqual({ mcpServers: { [DOOR_SERVER]: { command: cmd, args: ['todo-mcp', 'other'] } } }); expect(appPaste('grok-bot', cli)).toContain(`명령: ${cmd}\n인자: todo-mcp, grok-bot`); expect(appPaste('claude-code', cli)).toBeUndefined()
  })
})
describe('TK-3 · 끊기', () => {
  it('바로 못 들어오고, Claude 설정과 열쇠고리에서도 지운다', async () => {
    await apps.connect('claude-code'); const k = (await box.get('claude-code'))!; await apps.connect('grok-bot'); expect(await apps.cut('Claude Code')).toEqual({}); expect(door.keys.find(k)).toBeUndefined(); expect(await box.get('claude-code')).toBeNull(); expect(ran.at(-1)).toEqual(['mcp', 'remove', '--scope', 'user', DOOR_SERVER]); expect(names()).toEqual(['Grok Bot'])
    const r = await talk('claude-code', [hi, add()]); expect(r[0].error.message).toContain('다시 연결'); expect(r[1].result.isError).toBe(true)
  })
  it('Claude 설정을 못 지워도 열쇠는 없앤다 · 글로 이은 앱은 남은 커넥터를 알려 준다', async () => {
    await apps.connect('claude-code'); claude = () => ({ code: 1, out: 'boom' }); expect((await apps.cut('Claude Code')).note).toContain(DOOR_SERVER); await apps.connect('grok-bot'); expect((await apps.cut('Grok Bot')).note).toContain('Grok Bot'); expect(names()).toEqual([])
  })
  it('손으로 만든 열쇠도 끊는다 — Claude 설정은 건드리지 않는다', async () => { door.keys.add('할일이'); expect(await apps.cut('할일이')).toEqual({}); expect(ran).toEqual([]); await expect(apps.cut('할일이')).rejects.toThrow('이미') })
})
describe('TK-3 · 마지막으로 쓴 때', () => {
  it('부르기 전 · 부른 뒤 · 넣은 뒤가 다르고, 다시 켜도 남는다', async () => {
    await apps.connect('grok-bot'); expect(link('Grok Bot')).toEqual({ name: 'Grok Bot', app: 'grok-bot' }); await talk('grok-bot', [hi]); const at = new Date(clock).toISOString(); expect(link('Grok Bot')).toEqual({ name: 'Grok Bot', app: 'grok-bot', lastCall: at })
    clock += 5000; await talk('grok-bot', [add()]); expect(link('Grok Bot')?.lastAdd).toBe(new Date(clock).toISOString()); const again = new TodoDoor({ dir, port, version: 'x', tasks: {} as never, folders: () => [], log: () => {} }); expect(again.used('Grok Bot').add).toBe(new Date(clock).toISOString())
  })
  it('틀린 열쇠는 기록을 남기지 않고, 끊고 다시 이으면 처음부터다', async () => {
    await apps.connect('grok-bot'); await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer x' }, body: '{}' }); expect(link('Grok Bot')?.lastCall).toBeUndefined()
    await talk('grok-bot', [hi]); await apps.cut('Grok Bot'); await apps.connect('grok-bot'); expect(link('Grok Bot')?.lastCall).toBeUndefined()
  })
})
describe('TK-3 · 다리', () => {
  it('인사 · 목록 · 넣기가 그대로 오가고 알림에는 답하지 않는다', async () => {
    await apps.connect('other'); const r = await talk('other', [hi, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 3, method: 'tools/list' }, add(), '{깨진']); expect(r.map((x) => x.id)).toEqual([1, 3, 2, null]); expect(r[1].result.tools).toHaveLength(3); expect(r[2].result.content[0].text).toContain('넣었어요')
  })
  it('Folder Bot 이 꺼져 있어도 도구는 보이고, 부르면 켜 달라고 한다', async () => {
    await apps.connect('other'); const dead = `http://127.0.0.1:${await freePort()}/mcp`, r = await talk('other', [hi, { jsonrpc: '2.0', id: 3, method: 'tools/list' }, add()], dead); expect(r[0].result.protocolVersion).toBe('2025-06-18'); expect(r[1].result.tools).toHaveLength(3); expect(r[2].result.isError).toBe(true); expect(r[2].result.content[0].text).toContain('꺼져 있어요')
  })
  it('다시 이어 열쇠가 바뀌어도 떠 있던 다리가 새 열쇠로 이어 간다', async () => {
    await apps.connect('other'); const out: string[] = []; let step = 0
    const input = Readable.from((async function* () { yield `${JSON.stringify(hi)}\n`; await new Promise((r) => setTimeout(r, 80)); await apps.cut('그 밖의 앱'); await apps.connect('other'); step = 1; yield `${JSON.stringify(add())}\n` })())
    await doorBridge({ input, out: (l) => out.push(l), url: `http://127.0.0.1:${port}/mcp`, key: () => box.get('other'), version: 'x' }); expect(step).toBe(1); expect(JSON.parse(out[1]).result.isError).toBeUndefined()
  })
  it('너무 자주 부르면 사람 말로 알린다', async () => { await apps.connect('other'); const [r] = await (async () => { const out: string[] = []; await doorBridge({ input: Readable.from([`${JSON.stringify(add())}\n`]), out: (l) => out.push(l), url: 'x', key: () => box.get('other'), version: 'x', fetch: (async () => new Response('{}', { status: 429 })) as typeof fetch }); return out.map((l) => JSON.parse(l)) })(); expect(r.result.content[0].text).toContain('한 시간') })
})
